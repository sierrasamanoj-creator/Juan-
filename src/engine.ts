import {
  AGENT_META,
  AGENT_ORDER,
  CHARTED_IDS,
  DAILY_LOSS_PCT,
  DEFAULT_PROMPT,
  MAX_LEVERAGE,
  MAX_MARGIN_FRACTION,
  STOP_LOSS_PCT,
  TAKE_PROFIT_MAX,
  TAKE_PROFIT_MIN,
  createMarkets,
  idleAgents,
} from './constants'
import type {
  AgentId,
  ClosedTrade,
  Market,
  Position,
  Side,
  SimState,
  TradeLog,
} from './types'

let seq = 1
const uid = (prefix: string) => `${prefix}-${seq++}`

export function formatClock(ts = Date.now()): string {
  const d = new Date(ts)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function money(n: number): string {
  const sign = n < 0 ? '-' : ''
  return `${sign}$${Math.abs(n).toFixed(2)}`
}

export function lockedMargin(state: SimState): number {
  return state.positions.reduce((sum, p) => sum + p.margin, 0)
}

export function unrealized(state: SimState): number {
  return state.positions.reduce((sum, p) => sum + positionPnl(state, p), 0)
}

export function equityOf(state: SimState): number {
  return state.cash + lockedMargin(state) + unrealized(state)
}

export function dailyPnl(state: SimState): number {
  return equityOf(state) - state.dayStartEquity
}

export function dailyPnlPct(state: SimState): number {
  if (state.dayStartEquity <= 0) return 0
  return dailyPnl(state) / state.dayStartEquity
}

export function markPrice(state: SimState, marketId: string): number {
  return state.markets.find((m) => m.id === marketId)?.price ?? 0
}

export function positionPnl(state: SimState, position: Position): number {
  const mark = markPrice(state, position.marketId)
  if (!position.entry) return 0
  const move = (mark - position.entry) / position.entry
  const signed = position.side === 'long' ? move : -move
  return signed * position.notional
}

export function positionMovePct(state: SimState, position: Position): number {
  const mark = markPrice(state, position.marketId)
  if (!position.entry) return 0
  const move = (mark - position.entry) / position.entry
  return position.side === 'long' ? move : -move
}

export function createInitialState(): SimState {
  const markets = createMarkets()
  return {
    screen: 'connect',
    connected: false,
    connecting: false,
    prompt: DEFAULT_PROMPT,
    cash: 0,
    deposited: 0,
    dayStartEquity: 0,
    paused: false,
    pauseReport: null,
    positions: [],
    closed: [],
    logs: [],
    agents: idleAgents(),
    markets,
    chartMarketId: 'btc',
    scanIndex: 0,
    startedAt: null,
    wins: 0,
    losses: 0,
    openedTrades: 0,
    lastEquity: 0,
    walletHint: null,
    spinLines: [],
    feedStatus: 'idle',
    feedSources: '',
    feedUpdatedAt: null,
    feedError: null,
  }
}

function clone(state: SimState): SimState {
  return {
    ...state,
    positions: state.positions.map((p) => ({ ...p })),
    closed: state.closed.map((t) => ({ ...t })),
    logs: state.logs.map((l) => ({ ...l })),
    agents: state.agents.map((a) => ({ ...a })),
    markets: state.markets.map((m) => ({
      ...m,
      candles: m.candles.map((c) => ({ ...c })),
    })),
    spinLines: [...state.spinLines],
  }
}

function setAgent(state: SimState, id: AgentId, action: string) {
  state.agents = state.agents.map((row) =>
    row.id === id ? { ...row, action } : row,
  )
}

function pushLog(state: SimState, text: string, tone: TradeLog['tone']) {
  state.logs = [
    { id: uid('log'), time: formatClock(), text, tone },
    ...state.logs,
  ].slice(0, 24)
}

export function applyLiveSnapshot(
  state: SimState,
  snapshot: {
    updatedAt: number
    quotes: Array<{
      id: string
      price: number
      changePct: number
      source: string
      candles?: Market['candles']
      funding?: number
    }>
    errors: Record<string, string>
    sources: string[]
    fatal: string | null
  },
): SimState {
  const next = clone(state)
  const byId = new Map(snapshot.quotes.map((quote) => [quote.id, quote]))

  for (const market of next.markets) {
    const quote = byId.get(market.id)
    if (quote && quote.price > 0) {
      market.price = quote.price
      market.changePct = quote.changePct
      market.source = quote.source
      market.sourced = true
      market.feedError = null
      if (quote.funding !== undefined) market.funding = quote.funding
      if (quote.candles?.length) market.candles = quote.candles.map((c) => ({ ...c }))
      else if (market.candles.length) {
        const last = market.candles[market.candles.length - 1]
        last.c = quote.price
        last.h = Math.max(last.h, quote.price)
        last.l = Math.min(last.l, quote.price)
      }
    } else if (!market.sourced) {
      market.feedError = snapshot.errors[market.id] ?? 'sin feed en vivo'
    }
  }

  const sourcedCount = next.markets.filter((market) => market.sourced).length
  next.feedUpdatedAt = snapshot.updatedAt
  next.feedSources = snapshot.sources.join(' · ')
  if (snapshot.fatal || sourcedCount === 0) {
    next.feedStatus = 'error'
    next.feedError =
      snapshot.fatal ?? 'El feed en vivo falló. No se inventan precios.'
  } else if (sourcedCount < next.markets.length) {
    next.feedStatus = 'partial'
    const missing = next.markets
      .filter((market) => !market.sourced)
      .map((market) => market.ticker)
    next.feedError = `Sin dato real: ${missing.join(', ')}`
  } else {
    next.feedStatus = 'live'
    next.feedError = null
  }

  next.lastEquity = equityOf(next)
  if (next.paused || next.feedStatus === 'error') return next
  return applyRisk(next)
}

export function markFeedLoading(state: SimState): SimState {
  if (state.feedStatus === 'live' || state.feedStatus === 'partial') return state
  return { ...state, feedStatus: 'loading', feedError: null }
}

export function markFeedFailure(state: SimState, message: string): SimState {
  const next = clone(state)
  next.feedStatus = next.markets.some((market) => market.sourced) ? 'partial' : 'error'
  next.feedError = `${message} No se inventan precios.`
  return next
}

function closePosition(
  state: SimState,
  position: Position,
  reason: string,
  tone: TradeLog['tone'],
) {
  const pnl = positionPnl(state, position)
  state.cash += position.margin + pnl
  state.positions = state.positions.filter((p) => p.id !== position.id)
  const market = state.markets.find((m) => m.id === position.marketId)
  const trade: ClosedTrade = {
    id: uid('trade'),
    marketId: position.marketId,
    ticker: market?.ticker ?? position.marketId,
    side: position.side,
    leverage: position.leverage,
    pnl,
    reason,
    closedAt: Date.now(),
  }
  state.closed = [trade, ...state.closed]
  if (pnl >= 0) state.wins += 1
  else state.losses += 1
  const sign = pnl >= 0 ? '+' : '-'
  pushLog(
    state,
    `${formatClock()} CLOSE  $${trade.ticker}  ${sign}$${Math.abs(pnl).toFixed(2)} · ${reason}`,
    tone,
  )
  setAgent(state, 'diary', `cerró $${trade.ticker} ${sign}$${Math.abs(pnl).toFixed(2)}`)
  setAgent(state, 'trader', `cerró ${position.side.toUpperCase()} $${trade.ticker}`)
}

export function applyRisk(state: SimState): SimState {
  const next = state.positions === undefined ? clone(state) : state
  if (next.paused) return next

  for (const position of [...next.positions]) {
    const move = positionMovePct(next, position)
    if (move <= -position.slPct) {
      closePosition(next, position, 'stop -2%', 'stop')
      setAgent(next, 'risk', `stop -2% · $${next.markets.find((m) => m.id === position.marketId)?.ticker}`)
    } else if (move >= position.tpPct) {
      closePosition(
        next,
        position,
        `take profit +${Math.round(position.tpPct * 100)}%`,
        'close',
      )
    }
  }

  if (next.dayStartEquity > 0 && dailyPnlPct(next) <= -DAILY_LOSS_PCT) {
    return pauseForDailyLoss(next)
  }
  next.lastEquity = equityOf(next)
  return next
}

export function pauseForDailyLoss(state: SimState): SimState {
  const next = clone(state)
  for (const position of [...next.positions]) {
    closePosition(next, position, 'pausa diaria', 'stop')
  }
  next.paused = true
  const pnl = dailyPnl(next)
  next.pauseReport = `Pausa por pérdida diaria. PnL simulado ${money(pnl)} (${(dailyPnlPct(next) * 100).toFixed(2)}%). Límite -6%. Los 7 agentes se detienen y reportan. Dinero ficticio.`
  next.agents = AGENT_ORDER.map((id) => ({
    id,
    name: AGENT_META[id].name,
    backend: AGENT_META[id].backend,
    action: id === 'diary' ? 'reporte de pausa' : 'pausado · -6%',
  }))
  pushLog(next, `${formatClock()} PAUSE  daily loss -6% · report`, 'stop')
  next.lastEquity = equityOf(next)
  return next
}

function pickMarket(state: SimState): Market | null {
  const ranked = state.markets
    .filter((market) => market.sourced && market.price > 0)
    .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))
  if (!ranked.length) return null
  return ranked[state.scanIndex % ranked.length] ?? ranked[0]
}

function skepticVote(market: Market): { bull: number; bear: number; ok: boolean } {
  const bull = 2 + Math.floor(Math.random() * 4)
  const bear = Math.floor(Math.random() * 3)
  const aligned = market.changePct >= 0 ? bull >= bear : bear >= bull - 1
  return { bull, bear, ok: aligned || Math.random() > 0.12 }
}

export function runScan(state: SimState): SimState {
  if (state.paused || state.deposited <= 0 || state.screen !== 'perps') {
    return state
  }
  if (state.feedStatus === 'error' || state.feedStatus === 'idle' || state.feedStatus === 'loading') {
    const next = clone(state)
    setAgent(next, 'scanner', 'feed en vivo no disponible')
    setAgent(next, 'trader', 'sin fill · paper')
    return next
  }
  const next = clone(state)
  next.scanIndex += 1
  const market = pickMarket(next)
  if (!market) {
    setAgent(next, 'scanner', 'sin mercados con precio real')
    setAgent(next, 'trader', 'sin fill · paper')
    return next
  }
  const tideNote =
    market.funding === 0 && market.id === 'nvda'
      ? 'funding n/d · equity'
      : `funding ${market.funding >= 0 ? '+' : ''}${market.funding.toFixed(3)}% · OI ok`
  const vote = skepticVote(market)
  const side: Side =
    market.funding < 0 || market.changePct >= 0 ? 'long' : 'short'
  const reasons = [
    'funding flipped',
    'short squeeze',
    'breakout · vol 6×',
    'reclaim VWAP',
    'liq cluster above',
    'whales long 4M',
    'stops swept',
  ]
  const reason = reasons[next.scanIndex % reasons.length]

  setAgent(next, 'scanner', `scan → $${market.ticker} · ${reason}`)
  setAgent(next, 'tide', tideNote)
  setAgent(next, 'skeptic', `bull ${vote.bull} / bear ${vote.bear} · ${vote.ok ? 'ok' : 'veto'}`)

  if (!vote.ok) {
    setAgent(next, 'sizer', 'sin tamaño · veto')
    setAgent(next, 'trader', 'sin orden · paper')
    setAgent(next, 'risk', 'armado · -2%')
    setAgent(next, 'diary', 'ciclo sin trade')
    pushLog(next, `${formatClock()} SKIP  $${market.ticker} · skeptic veto`, 'info')
    return next
  }

  if (next.positions.length > 0) {
    setAgent(next, 'sizer', 'posición abierta · espera')
    setAgent(next, 'trader', 'gestionando paper')
    setAgent(next, 'risk', 'vigilando stop -2%')
    return applyRisk(next)
  }

  const equity = equityOf(next)
  const leverage = Math.min(MAX_LEVERAGE, market.maxLev)
  const maxMargin = Math.min(equity * MAX_MARGIN_FRACTION, next.cash)
  const riskNotional = equity
  const notional = Math.min(maxMargin * leverage, riskNotional, next.cash * leverage)
  const margin = notional / Math.max(leverage, 1)
  setAgent(
    next,
    'sizer',
    `size ${Math.round((margin / Math.max(equity, 1)) * 100)}% · ${leverage}x`,
  )

  if (margin < 1) {
    setAgent(next, 'trader', 'sin margen ficticio')
    return next
  }

  const tpPct =
    TAKE_PROFIT_MIN + Math.random() * (TAKE_PROFIT_MAX - TAKE_PROFIT_MIN)
  const position: Position = {
    id: uid('pos'),
    marketId: market.id,
    side,
    leverage,
    margin,
    notional: margin * leverage,
    entry: market.price,
    slPct: STOP_LOSS_PCT,
    tpPct,
    openedAt: Date.now(),
    reason,
  }
  next.cash -= margin
  next.positions = [position]
  next.openedTrades += 1
  next.chartMarketId = CHARTED_IDS.includes(market.id)
    ? market.id
    : next.chartMarketId
  setAgent(next, 'trader', `${side} $${market.ticker} · ${leverage}x paper`)
  setAgent(next, 'risk', 'armed · -2%')
  setAgent(next, 'diary', `abrió ${side} $${market.ticker}`)
  pushLog(
    next,
    `${formatClock()} ${side.toUpperCase()}  $${market.ticker}  ${leverage}x · ${reason}`,
    side,
  )
  next.lastEquity = equityOf(next)
  return next
}

export function cycleChart(state: SimState): SimState {
  const next = clone(state)
  const idx = CHARTED_IDS.indexOf(next.chartMarketId)
  next.chartMarketId = CHARTED_IDS[(idx + 1) % CHARTED_IDS.length]
  return next
}

export function depositFake(state: SimState, amount: number): SimState {
  const next = clone(state)
  const value = Math.max(0, Math.round(amount * 100) / 100)
  next.cash = value
  next.deposited = value
  next.dayStartEquity = value
  next.lastEquity = value
  next.paused = false
  next.pauseReport = null
  next.startedAt = Date.now()
  next.wins = 0
  next.losses = 0
  next.openedTrades = 0
  next.positions = []
  next.closed = []
  next.logs = []
  next.agents = idleAgents().map((row) => ({
    ...row,
    action: 'despertando…',
  }))
  pushLog(next, `${formatClock()} DEPOSIT  ${money(value)} USDC ficticio`, 'info')
  return next
}

export function forceDailyLoss(state: SimState): SimState {
  if (state.deposited <= 0) return state
  const next = clone(state)
  next.paused = false
  next.pauseReport = null

  for (const position of [...next.positions]) {
    if (markPrice(next, position.marketId) > 0) {
      closePosition(next, position, 'estrés de simulación', 'stop')
    }
  }

  const target = next.dayStartEquity * (1 - DAILY_LOSS_PCT)
  const current = equityOf(next)
  if (current > target) {
    next.cash = Math.max(0, next.cash - (current - target))
  }
  pushLog(next, `${formatClock()} STRESS  paper -6% · precios reales intactos`, 'info')
  return pauseForDailyLoss(next)
}

export function resetSimulation(): SimState {
  return createInitialState()
}
