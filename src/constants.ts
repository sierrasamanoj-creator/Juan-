import type { AgentId, AgentRow, Market } from './types'

export const DEFAULT_PROMPT =
  'Run 7 agents: Scanner, Tide, Skeptic, Sizer, Trader, Risk, Diary. Scan 11 pump.fun perps every 15 minutes. Long or short up to 40x, max 40% per trade. Stop-loss at -2% on every position, take profit +3-6%. Daily loss -6% -> pause and report.'

export const MAX_LEVERAGE = 40
export const MAX_MARGIN_FRACTION = 0.4
export const STOP_LOSS_PCT = 0.02
export const TAKE_PROFIT_MIN = 0.03
export const TAKE_PROFIT_MAX = 0.06
export const DAILY_LOSS_PCT = 0.06
export const SCAN_MS = 8000
export const FEED_MS = 5000
export const CANDLE_MS = 20000
export const CHART_CYCLE_MS = 5500

export const AGENT_META: Record<
  AgentId,
  { name: string; backend: string; idle: string }
> = {
  scanner: { name: 'Scanner', backend: 'perps-mcp', idle: 'en espera' },
  tide: { name: 'Tide', backend: 'funding-cli', idle: 'en espera' },
  skeptic: { name: 'Skeptic', backend: 'TradingAgents', idle: 'en espera' },
  sizer: { name: 'Sizer', backend: 'risk-kit', idle: 'en espera' },
  trader: { name: 'Trader', backend: 'pumpclaw', idle: 'en espera' },
  risk: { name: 'Risk', backend: 'stop-guard', idle: 'armado · -2%' },
  diary: { name: 'Diary', backend: 'trade-journal', idle: 'journal abierto' },
}

export const AGENT_ORDER: AgentId[] = [
  'scanner',
  'tide',
  'skeptic',
  'sizer',
  'trader',
  'risk',
  'diary',
]

export function idleAgents(): AgentRow[] {
  return AGENT_ORDER.map((id) => ({
    id,
    name: AGENT_META[id].name,
    backend: AGENT_META[id].backend,
    action: AGENT_META[id].idle,
  }))
}

const SEED: Array<Omit<Market, 'changePct' | 'funding' | 'candles' | 'source' | 'sourced' | 'feedError' | 'price'>> = [
  { id: 'btc', name: 'Bitcoin', ticker: 'BTC', maxLev: 40, charted: true },
  { id: 'sol', name: 'Solana', ticker: 'SOL', maxLev: 20, charted: true },
  { id: 'hype', name: 'Hyperliquid', ticker: 'HYPE', maxLev: 10, charted: true },
  { id: 'eth', name: 'Ethereum', ticker: 'ETH', maxLev: 25, charted: true },
  { id: 'zec', name: 'Zcash', ticker: 'ZEC', maxLev: 30, charted: true },
  { id: 'xrp', name: 'XRP', ticker: 'XRP', maxLev: 20, charted: true },
  { id: 'nvda', name: 'NVIDIA', ticker: 'NVDA', maxLev: 30, charted: true },
  { id: 'doge', name: 'Dogecoin', ticker: 'DOGE', maxLev: 15, charted: false },
  { id: 'bonk', name: 'Bonk', ticker: 'BONK', maxLev: 10, charted: false },
  { id: 'wif', name: 'dogwifhat', ticker: 'WIF', maxLev: 12, charted: false },
  { id: 'pepe', name: 'Pepe', ticker: 'PEPE', maxLev: 10, charted: false },
]

export const BINANCE_SYMBOLS: Record<string, string> = {
  btc: 'BTCUSDT',
  eth: 'ETHUSDT',
  sol: 'SOLUSDT',
  hype: 'HYPEUSDT',
  zec: 'ZECUSDT',
  xrp: 'XRPUSDT',
  doge: 'DOGEUSDT',
  bonk: 'BONKUSDT',
  wif: 'WIFUSDT',
  pepe: 'PEPEUSDT',
}

export const COINBASE_PAIRS: Record<string, string> = {
  btc: 'BTC-USD',
  eth: 'ETH-USD',
  sol: 'SOL-USD',
  hype: 'HYPE-USD',
  zec: 'ZEC-USD',
  xrp: 'XRP-USD',
  doge: 'DOGE-USD',
  bonk: 'BONK-USD',
  wif: 'WIF-USD',
  pepe: 'PEPE-USD',
}

export const HYPERLIQUID_COINS: Record<string, string> = {
  btc: 'BTC',
  eth: 'ETH',
  sol: 'SOL',
  hype: 'HYPE',
  zec: 'ZEC',
  xrp: 'XRP',
  doge: 'DOGE',
  wif: 'WIF',
  bonk: 'kBONK',
  pepe: 'kPEPE',
}

export function createMarkets(): Market[] {
  return SEED.map((item) => ({
    ...item,
    price: 0,
    changePct: 0,
    funding: 0,
    candles: [],
    source: null,
    sourced: false,
    feedError: 'esperando feed en vivo',
  }))
}

export const CHARTED_IDS = SEED.filter((m) => m.charted).map((m) => m.id)

export const SPIN_LINES = [
  '- scanner -> perps-mcp',
  '- tide -> funding-cli',
  '- skeptic -> TradingAgents',
  '- sizer -> risk-kit',
  '- trader -> pumpclaw',
  '- risk -> stop-guard',
  '- diary -> trade-journal',
]
