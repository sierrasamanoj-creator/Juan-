export type Screen =
  | 'connect'
  | 'connected'
  | 'desk'
  | 'spinup'
  | 'wallet'
  | 'deposit'
  | 'confirm'
  | 'deposited'
  | 'perps'

export type Side = 'long' | 'short'

export type AgentId =
  | 'scanner'
  | 'tide'
  | 'skeptic'
  | 'sizer'
  | 'trader'
  | 'risk'
  | 'diary'

export interface Candle {
  t: number
  o: number
  h: number
  l: number
  c: number
}

export interface Market {
  id: string
  name: string
  ticker: string
  maxLev: number
  price: number
  changePct: number
  funding: number
  candles: Candle[]
  charted: boolean
  source: string | null
  sourced: boolean
  feedError: string | null
}

export type FeedStatus = 'idle' | 'loading' | 'live' | 'partial' | 'error'

export interface LiveQuote {
  id: string
  price: number
  changePct: number
  source: string
  candles?: Candle[]
  funding?: number
}

export interface Position {
  id: string
  marketId: string
  side: Side
  leverage: number
  margin: number
  notional: number
  entry: number
  slPct: number
  tpPct: number
  openedAt: number
  reason: string
}

export interface ClosedTrade {
  id: string
  marketId: string
  ticker: string
  side: Side
  leverage: number
  pnl: number
  reason: string
  closedAt: number
}

export interface TradeLog {
  id: string
  time: string
  text: string
  tone: 'long' | 'short' | 'close' | 'stop' | 'info'
}

export interface AgentRow {
  id: AgentId
  name: string
  backend: string
  action: string
}

export interface SimState {
  screen: Screen
  connected: boolean
  connecting: boolean
  prompt: string
  cash: number
  deposited: number
  dayStartEquity: number
  paused: boolean
  pauseReport: string | null
  positions: Position[]
  closed: ClosedTrade[]
  logs: TradeLog[]
  agents: AgentRow[]
  markets: Market[]
  chartMarketId: string
  scanIndex: number
  startedAt: number | null
  wins: number
  losses: number
  openedTrades: number
  lastEquity: number
  walletHint: string | null
  spinLines: string[]
  feedStatus: FeedStatus
  feedSources: string
  feedUpdatedAt: number | null
  feedError: string | null
}
