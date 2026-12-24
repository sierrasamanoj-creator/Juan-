import {
  BINANCE_SYMBOLS,
  COINBASE_PAIRS,
  HYPERLIQUID_COINS,
} from './constants'
import type { Candle, LiveQuote } from './types'

const BINANCE = 'https://data-api.binance.vision'
const COINBASE = 'https://api.exchange.coinbase.com'
const HYPERLIQUID = 'https://api.hyperliquid.xyz/info'
const BIQUOTE = 'https://biquote.io/api/NVDA'

export interface LiveSnapshot {
  updatedAt: number
  quotes: LiveQuote[]
  errors: Record<string, string>
  sources: string[]
  fatal: string | null
}

async function getJson(url: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(url, {
    ...init,
    credentials: 'omit',
  })
  if (!response.ok) {
    throw new Error(`${response.status} ${url}`)
  }
  return response.json()
}

function asNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : NaN
}

async function fetchBinanceQuotes(): Promise<LiveQuote[]> {
  const symbols = Object.values(BINANCE_SYMBOLS)
  const url = `${BINANCE}/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`
  const rows = (await getJson(url)) as Array<{
    symbol: string
    lastPrice: string
    priceChangePercent: string
  }>
  const bySymbol = new Map(rows.map((row) => [row.symbol, row]))
  const quotes: LiveQuote[] = []
  for (const [id, symbol] of Object.entries(BINANCE_SYMBOLS)) {
    const row = bySymbol.get(symbol)
    const price = asNumber(row?.lastPrice)
    if (!row || !(price > 0)) continue
    quotes.push({
      id,
      price,
      changePct: asNumber(row.priceChangePercent) || 0,
      source: 'Binance spot',
    })
  }
  return quotes
}

async function fetchCoinbaseQuote(id: string): Promise<LiveQuote | null> {
  const pair = COINBASE_PAIRS[id]
  if (!pair) return null
  const row = (await getJson(`${COINBASE}/products/${pair}/ticker`)) as {
    price?: string
  }
  const price = asNumber(row.price)
  if (!(price > 0)) return null
  return { id, price, changePct: 0, source: 'Coinbase spot' }
}

async function fetchBinanceCandles(id: string): Promise<Candle[]> {
  const symbol = BINANCE_SYMBOLS[id]
  if (!symbol) return []
  const rows = (await getJson(
    `${BINANCE}/api/v3/klines?symbol=${symbol}&interval=1m&limit=60`,
  )) as Array<[number, string, string, string, string]>
  return rows.map((row) => ({
    t: row[0],
    o: asNumber(row[1]),
    h: asNumber(row[2]),
    l: asNumber(row[3]),
    c: asNumber(row[4]),
  }))
}

async function fetchCoinbaseCandles(id: string): Promise<Candle[]> {
  const pair = COINBASE_PAIRS[id]
  if (!pair) return []
  const rows = (await getJson(
    `${COINBASE}/products/${pair}/candles?granularity=60`,
  )) as Array<[number, number, number, number, number]>
  return rows
    .slice(0, 60)
    .reverse()
    .map((row) => ({
      t: row[0] * 1000,
      o: row[3],
      h: row[2],
      l: row[1],
      c: row[4],
    }))
}

async function fetchNvidiaQuote(): Promise<LiveQuote> {
  const row = (await getJson(BIQUOTE)) as {
    bid?: number
    ask?: number
    last?: number
    dayDiffPercent?: number
  }
  const last = asNumber(row.last)
  const bid = asNumber(row.bid)
  const ask = asNumber(row.ask)
  const mid = bid > 0 && ask > 0 ? (bid + ask) / 2 : NaN
  const price = last > 0 ? last : mid
  if (!(price > 0)) throw new Error('biquote NVDA sin precio')
  return {
    id: 'nvda',
    price,
    changePct: asNumber(row.dayDiffPercent) || 0,
    source: 'biquote NVDA',
  }
}

async function fetchNvidiaCandles(): Promise<Candle[]> {
  const row = (await getJson(`${BIQUOTE}/ohlc?interval=1m`)) as {
    bars?: Array<{
      openTime: string
      open: number
      high: number
      low: number
      close: number
    }>
  }
  return (row.bars ?? [])
    .slice()
    .reverse()
    .map((bar) => ({
      t: Date.parse(bar.openTime),
      o: bar.open,
      h: bar.high,
      l: bar.low,
      c: bar.close,
    }))
    .filter((candle) => candle.c > 0)
}

async function fetchFunding(): Promise<Record<string, number>> {
  const payload = await getJson(HYPERLIQUID, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
  })
  const [meta, ctxs] = payload as [
    { universe: Array<{ name: string }> },
    Array<{ funding?: string }>,
  ]
  const funding: Record<string, number> = {}
  for (const [id, coin] of Object.entries(HYPERLIQUID_COINS)) {
    const index = meta.universe.findIndex((asset) => asset.name === coin)
    if (index < 0) continue
    const rate = asNumber(ctxs[index]?.funding)
    if (Number.isFinite(rate)) funding[id] = rate * 100
  }
  return funding
}

export async function fetchLiveSnapshot(
  chartMarketId: string,
  withCandles: boolean,
): Promise<LiveSnapshot> {
  const quotes: LiveQuote[] = []
  const errors: Record<string, string> = {}
  const sources = new Set<string>()

  try {
    const binance = await fetchBinanceQuotes()
    quotes.push(...binance)
    if (binance.length) sources.add('Binance spot')
  } catch (error) {
    errors.binance = error instanceof Error ? error.message : 'Binance falló'
  }

  for (const id of Object.keys(COINBASE_PAIRS)) {
    if (quotes.some((quote) => quote.id === id)) continue
    try {
      const fallback = await fetchCoinbaseQuote(id)
      if (fallback) {
        quotes.push(fallback)
        sources.add('Coinbase spot')
      } else {
        errors[id] = 'sin precio público'
      }
    } catch (error) {
      errors[id] = error instanceof Error ? error.message : 'Coinbase falló'
    }
  }

  try {
    const nvda = await fetchNvidiaQuote()
    quotes.push(nvda)
    sources.add('biquote NVDA')
  } catch (error) {
    errors.nvda = error instanceof Error ? error.message : 'NVIDIA sin fuente'
  }

  try {
    const funding = await fetchFunding()
    for (const quote of quotes) {
      if (funding[quote.id] !== undefined) quote.funding = funding[quote.id]
    }
    if (Object.keys(funding).length) sources.add('Hyperliquid funding')
  } catch {
    // Funding is optional; Tide will say it is unavailable.
  }

  if (withCandles) {
    const quote = quotes.find((item) => item.id === chartMarketId)
    if (quote) {
      try {
        quote.candles =
          chartMarketId === 'nvda'
            ? await fetchNvidiaCandles()
            : await fetchBinanceCandles(chartMarketId)
        if (!quote.candles.length && chartMarketId !== 'nvda') {
          quote.candles = await fetchCoinbaseCandles(chartMarketId)
        }
      } catch (error) {
        errors[`${chartMarketId}-candles`] =
          error instanceof Error ? error.message : 'velas no disponibles'
      }
    }
  }

  const fatal =
    quotes.length === 0
      ? 'No hay feed público en vivo. No se inventan precios.'
      : null

  return {
    updatedAt: Date.now(),
    quotes,
    errors,
    sources: [...sources],
    fatal,
  }
}
