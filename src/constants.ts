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
export const TICK_MS = 450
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

const SEED: Array<Omit<Market, 'changePct' | 'funding' | 'candles'>> = [
  { id: 'btc', name: 'Bitcoin', ticker: 'BTC', maxLev: 40, price: 97840, charted: true },
  { id: 'sol', name: 'Solana', ticker: 'SOL', maxLev: 20, price: 178.4, charted: true },
  { id: 'hype', name: 'Hyperliquid', ticker: 'HYPE', maxLev: 10, price: 28.6, charted: true },
  { id: 'eth', name: 'Ethereum', ticker: 'ETH', maxLev: 25, price: 3420, charted: true },
  { id: 'zec', name: 'Zcash', ticker: 'ZEC', maxLev: 30, price: 42.8, charted: true },
  { id: 'xrp', name: 'XRP', ticker: 'XRP', maxLev: 20, price: 2.18, charted: true },
  { id: 'nvda', name: 'NVIDIA', ticker: 'NVDA', maxLev: 30, price: 128.4, charted: true },
  { id: 'doge', name: 'Dogecoin', ticker: 'DOGE', maxLev: 15, price: 0.164, charted: false },
  { id: 'bonk', name: 'Bonk', ticker: 'BONK', maxLev: 10, price: 0.000024, charted: false },
  { id: 'wif', name: 'dogwifhat', ticker: 'WIF', maxLev: 12, price: 1.92, charted: false },
  { id: 'pepe', name: 'Pepe', ticker: 'PEPE', maxLev: 10, price: 0.000011, charted: false },
]

function seedCandles(price: number, now: number): Market['candles'] {
  const candles: Market['candles'] = []
  let close = price * 0.985
  for (let i = 48; i >= 0; i -= 1) {
    const drift = (Math.sin(i / 3.2) * 0.6 + (Math.random() - 0.5) * 1.4) * price * 0.006
    const open = close
    close = Math.max(price * 0.2, open + drift)
    const high = Math.max(open, close) * (1 + Math.random() * 0.003)
    const low = Math.min(open, close) * (1 - Math.random() * 0.003)
    candles.push({ t: now - i * 60_000, o: open, h: high, l: low, c: close })
  }
  candles[candles.length - 1].c = price
  return candles
}

export function createMarkets(now = Date.now()): Market[] {
  return SEED.map((item) => ({
    ...item,
    changePct: 0,
    funding: (Math.random() - 0.5) * 0.02,
    candles: seedCandles(item.price, now),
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
