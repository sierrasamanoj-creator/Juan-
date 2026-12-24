import {
  DAILY_LOSS_PCT,
  MAX_LEVERAGE,
  MAX_MARGIN_FRACTION,
  STOP_LOSS_PCT,
} from './constants'
import {
  applyLiveSnapshot,
  applyRisk,
  createInitialState,
  dailyPnlPct,
  depositFake,
  equityOf,
  forceDailyLoss,
  runScan,
} from './engine'

function assert(cond: unknown, message: string) {
  if (!cond) throw new Error(message)
}

function withFixtureQuotes(state: ReturnType<typeof createInitialState>) {
  return applyLiveSnapshot(state, {
    updatedAt: Date.now(),
    quotes: state.markets.map((market, index) => ({
      id: market.id,
      price: 100 + index,
      changePct: index % 2 === 0 ? 0.4 : -0.3,
      source: 'fixture',
      funding: 0.001,
      candles: [
        { t: Date.now() - 60_000, o: 100, h: 101, l: 99, c: 100 },
        { t: Date.now(), o: 100, h: 102, l: 99, c: 100 + index },
      ],
    })),
    errors: {},
    sources: ['fixture'],
    fatal: null,
  })
}

let state = depositFake(createInitialState(), 146)
state = { ...state, screen: 'perps', startedAt: Date.now() }
state = withFixtureQuotes(state)

assert(equityOf(state) === 146, 'deposit should set fictitious equity to 146')
assert(state.feedStatus === 'live', 'fixture quotes should mark the feed live')

for (let i = 0; i < 12; i += 1) {
  state = runScan(state)
  if (state.positions[0]) break
}

const position = state.positions[0]
assert(position, 'scan should open a paper position')
assert(state.openedTrades === 1, 'opening a paper trade increments the trade counter')
assert(state.positions.length === 1, 'open-trade counter should show the live paper position')
assert(position.leverage <= MAX_LEVERAGE, 'leverage cap 40x')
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
assert(state.openedTrades === 1, 'closed paper trades stay in the trade counter')
assert(state.wins + state.losses === 1, 'closing a paper trade updates W/L')

state = depositFake(createInitialState(), 146)
state = { ...state, screen: 'perps', startedAt: Date.now() }
state = forceDailyLoss(state)
assert(state.paused, 'daily loss should pause agents')
assert(dailyPnlPct(state) <= -DAILY_LOSS_PCT + 0.0001, 'pause at -6% daily loss')
assert(dailyPnlPct(state) >= -DAILY_LOSS_PCT - 0.01, 'pause stays near the -6% limit')
assert(
  state.markets.every((item) => item.price === 0),
  'daily-loss stress must not invent market prices',
)

const failed = applyLiveSnapshot(createInitialState(), {
  updatedAt: Date.now(),
  quotes: [],
  errors: {},
  sources: [],
  fatal: 'No hay feed público en vivo. No se inventan precios.',
})
assert(failed.feedStatus === 'error', 'failed feed must be visible')
assert(
  failed.markets.every((item) => item.price === 0 && !item.sourced),
  'failed feed must not invent prices',
)

console.log('engine checks passed', {
  equity: equityOf(state).toFixed(2),
  paused: state.paused,
  daily: (dailyPnlPct(state) * 100).toFixed(2),
})
