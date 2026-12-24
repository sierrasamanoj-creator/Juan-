import {
  DAILY_LOSS_PCT,
  MAX_LEVERAGE,
  MAX_MARGIN_FRACTION,
  STOP_LOSS_PCT,
} from './constants'
import {
  applyRisk,
  createInitialState,
  dailyPnlPct,
  depositFake,
  equityOf,
  forceDailyLoss,
  positionMovePct,
  runScan,
} from './engine'

function assert(cond: unknown, message: string) {
  if (!cond) throw new Error(message)
}

let state = depositFake(createInitialState(), 146)
state = { ...state, screen: 'perps', startedAt: Date.now() }

assert(equityOf(state) === 146, 'deposit should set fictitious equity to 146')

for (let i = 0; i < 12; i += 1) {
  state = runScan(state)
  if (state.positions[0]) break
}

const position = state.positions[0]
assert(position, 'scan should open a paper position')
assert(position.leverage <= MAX_LEVERAGE, 'leverage cap 40x')
assert(position.leverage <= 40, 'hard leverage cap')
assert(
  position.margin <= 146 * MAX_MARGIN_FRACTION + 0.001,
  'max 40% margin per trade',
)
assert(position.notional <= 146 + 0.01, 'stop-loss risk stays near 2% of equity')
assert(position.slPct === STOP_LOSS_PCT, 'stop-loss -2%')
assert(position.tpPct >= 0.03 && position.tpPct <= 0.06, 'take profit +3-6%')

const market = state.markets.find((m) => m.id === position.marketId)!
market.price =
  position.side === 'long'
    ? position.entry * (1 - STOP_LOSS_PCT - 0.001)
    : position.entry * (1 + STOP_LOSS_PCT + 0.001)
state = applyRisk(state)
assert(state.positions.length === 0, 'stop-loss should close the paper position')
assert(
  Math.abs(positionMovePct({ ...state, positions: [position] }, position)) >= 0,
  'move helper stays defined',
)

state = depositFake(createInitialState(), 146)
state = { ...state, screen: 'perps', startedAt: Date.now() }
state = forceDailyLoss(state)
assert(state.paused, 'daily loss should pause agents')
assert(dailyPnlPct(state) <= -DAILY_LOSS_PCT + 0.0001, 'pause at -6% daily loss')
assert(dailyPnlPct(state) >= -DAILY_LOSS_PCT - 0.01, 'pause stays near the -6% limit')
assert(state.pauseReport?.includes('ficticio') || state.pauseReport?.includes('-6%'), 'pause report present')

console.log('engine checks passed', {
  equity: equityOf(state).toFixed(2),
  paused: state.paused,
  daily: (dailyPnlPct(state) * 100).toFixed(2),
})
