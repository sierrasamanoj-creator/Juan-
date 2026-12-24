import { useEffect, useMemo, useRef, useState } from 'react'
import { Chart } from './Chart'
import {
  AGENT_ORDER,
  CANDLE_MS,
  CHART_CYCLE_MS,
  FEED_MS,
  SCAN_MS,
  SPIN_LINES,
} from './constants'
import {
  applyLiveSnapshot,
  cycleChart,
  dailyPnl,
  depositFake,
  equityOf,
  forceDailyLoss,
  markFeedFailure,
  markFeedLoading,
  money,
  resetSimulation,
  runScan,
} from './engine'
import { fetchLiveSnapshot } from './marketData'
import type { Screen, SimState } from './types'
import { createInitialState } from './engine'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫']

function splitMoney(value: number) {
  const abs = Math.abs(value)
  const [whole, cents] = abs.toFixed(2).split('.')
  return { sign: value < 0 ? '-' : '', whole, cents }
}

function elapsedLabel(startedAt: number | null) {
  if (!startedAt) return '0h 0m'
  const mins = Math.max(0, Math.floor((Date.now() - startedAt) / 60000))
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return `${h}h ${m}m`
}

export default function App() {
  const [state, setState] = useState<SimState>(() => createInitialState())
  const [depositInput, setDepositInput] = useState('0')
  const [slide, setSlide] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const [clock, setClock] = useState(() => new Date().toTimeString().slice(0, 5))
  const chartIdRef = useRef('btc')

  const equity = equityOf(state)
  const pnl = dailyPnl(state)
  const chartMarket =
    state.markets.find((m) => m.id === state.chartMarketId) ?? state.markets[0]
  const openPosition = state.positions[0] ?? null
  const openMarket = openPosition
    ? state.markets.find((m) => m.id === openPosition.marketId)
    : null
  const tradeCount = state.openedTrades
  const openCount = state.positions.length
  const depositAmount = Number(depositInput) || 0

  const showToast = (text: string) => {
    setToast(text)
    window.setTimeout(() => setToast(null), 2400)
  }

  const go = (screen: Screen) => setState((s) => ({ ...s, screen }))

  useEffect(() => {
    if (state.screen !== 'connected') return
    const t = window.setTimeout(() => go('desk'), 1400)
    return () => window.clearTimeout(t)
  }, [state.screen])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(new Date().toTimeString().slice(0, 5))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (state.screen !== 'spinup') return
    let i = 0
    const timer = window.setInterval(() => {
      i += 1
      setState((s) => ({ ...s, spinLines: SPIN_LINES.slice(0, i) }))
      if (i >= SPIN_LINES.length) {
        window.clearInterval(timer)
        window.setTimeout(() => go('wallet'), 1400)
      }
    }, 280)
    return () => window.clearInterval(timer)
  }, [state.screen])

  useEffect(() => {
    if (state.screen !== 'deposited') return
    const t = window.setTimeout(() => go('perps'), 1800)
    return () => window.clearTimeout(t)
  }, [state.screen])

  useEffect(() => {
    chartIdRef.current = state.chartMarketId
  }, [state.chartMarketId])

  useEffect(() => {
    let cancelled = false
    const pull = async (withCandles: boolean) => {
      setState((s) => markFeedLoading(s))
      try {
        const snapshot = await fetchLiveSnapshot(chartIdRef.current, withCandles)
        if (!cancelled) setState((s) => applyLiveSnapshot(s, snapshot))
      } catch (error) {
        if (!cancelled) {
          const message =
            error instanceof Error ? error.message : 'feed en vivo falló'
          setState((s) => markFeedFailure(s, message))
        }
      }
    }
    void pull(true)
    const feed = window.setInterval(() => void pull(false), FEED_MS)
    const candles = window.setInterval(() => void pull(true), CANDLE_MS)
    return () => {
      cancelled = true
      window.clearInterval(feed)
      window.clearInterval(candles)
    }
  }, [])

  useEffect(() => {
    if (state.feedStatus !== 'live' && state.feedStatus !== 'partial') return
    let cancelled = false
    void fetchLiveSnapshot(state.chartMarketId, true)
      .then((snapshot) => {
        if (!cancelled) setState((s) => applyLiveSnapshot(s, snapshot))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [state.chartMarketId, state.feedStatus])

  useEffect(() => {
    if (state.screen !== 'perps' || state.paused) return
    if (state.feedStatus !== 'live' && state.feedStatus !== 'partial') return
    const scan = window.setInterval(() => {
      setState((s) => (s.screen === 'perps' && !s.paused ? runScan(s) : s))
    }, SCAN_MS)
    const chart = window.setInterval(() => {
      setState((s) => (s.screen === 'perps' ? cycleChart(s) : s))
    }, CHART_CYCLE_MS)
    const first = window.setTimeout(() => {
      setState((s) => (s.screen === 'perps' && !s.paused ? runScan(s) : s))
    }, 900)
    return () => {
      window.clearInterval(scan)
      window.clearInterval(chart)
      window.clearTimeout(first)
    }
  }, [state.screen, state.paused, state.feedStatus])

  const connectPump = () => {
    setState((s) => ({ ...s, connecting: true }))
    window.setTimeout(() => {
      setState((s) => ({
        ...s,
        connecting: false,
        connected: true,
        screen: 'connected',
      }))
    }, 900)
  }

  const submitPrompt = () => {
    if (!state.prompt.trim()) return
    setState((s) => ({ ...s, screen: 'spinup', spinLines: [] }))
  }

  const pressKey = (key: string) => {
    setDepositInput((prev) => {
      if (key === '⌫') return prev.length <= 1 ? '0' : prev.slice(0, -1)
      if (key === '.' && prev.includes('.')) return prev
      if (prev === '0' && key !== '.') return key
      if (prev.replace('.', '').length >= 6) return prev
      return prev + key
    })
  }

  const confirmDeposit = () => {
    if (depositAmount <= 0) return
    setState((s) => ({
      ...depositFake(s, depositAmount),
      screen: 'deposited',
    }))
    setSlide(0)
  }

  const agentsLive = state.screen === 'perps' && !state.paused
  const balance = splitMoney(state.screen === 'perps' ? equity : state.cash)
  const ticker = useMemo(
    () =>
      state.markets
        .filter((m) => m.charted)
        .map((m) => `$${m.ticker} ${m.changePct >= 0 ? '+' : ''}${m.changePct.toFixed(1)}%`),
    [state.markets],
  )

  return (
    <div className="stage">
      <div className="phone">
        <div className="sim-banner">
          SIMULACIÓN · dinero ficticio · sin wallets ni órdenes reales
        </div>

        {state.screen === 'connect' && (
          <section className="screen connect">
            <h1>Connect exchange</h1>
            <p className="lede">
              ← Claude trades perps through an API wallet.
              <br />
              Your funds stay on the exchange.
            </p>
            <p className="note">
              Esta pantalla solo simula la conexión. No se pide seed, clave
              privada ni depósito real.
            </p>
            <button
              className={`ex-card ${state.connecting ? 'active' : ''}`}
              onClick={connectPump}
              disabled={state.connecting}
            >
              <span className="pill-icon">◉</span>
              <span className="ex-copy">
                <strong>
                  pump.fun Perps <em>Recommended</em>
                </strong>
                <small>On-chain perps · USDC · 11 markets · simulado</small>
              </span>
              {state.connecting ? <span className="spin" /> : <span className="chev">›</span>}
            </button>
            <button
              className="ex-card muted"
              onClick={() =>
                showToast('Simulación: MetaMask no se conecta. Usa pump.fun Perps ficticio.')
              }
            >
              <span className="fox">🦊</span>
              <span className="ex-copy">
                <strong>MetaMask</strong>
                <small>EVM wallet · Arbitrum · no disponible en esta demo</small>
              </span>
              <span className="chev">›</span>
            </button>
            <button
              className="ex-card muted"
              onClick={() =>
                showToast('Simulación: Phantom no se conecta. No hay wallet real.')
              }
            >
              <span className="ghost">👻</span>
              <span className="ex-copy">
                <strong>Phantom</strong>
                <small>Solana & EVM wallet · no disponible en esta demo</small>
              </span>
              <span className="chev">›</span>
            </button>
          </section>
        )}

        {state.screen === 'connected' && (
          <section className="screen center-screen">
            <div className="link-row">
              <span className="burst">✳</span>
              <span className="dash" />
              <span className="pill-icon big">◉</span>
            </div>
            <h2>Claude × pump.fun Perps connected</h2>
            <p>API wallet · trade-only · no withdrawals</p>
            <p className="note">Conexión simulada · API wallet ficticia</p>
          </section>
        )}

        {(state.screen === 'desk' || state.screen === 'spinup') && (
          <section className="screen desk">
            <header className="topbar">
              <div>
                <div className="brand">
                  <span className="burst">✳</span> Claude Fable 5.2
                </div>
                <small>
                  {state.screen === 'spinup'
                    ? '7 agents · arming…'
                    : '7 agents · 0 trades opened'}
                </small>
              </div>
              <span className="live">● SIM</span>
            </header>
            <div className="agent-strip">
              {AGENT_ORDER.map((id) => {
                const agent = state.agents.find((a) => a.id === id)!
                return (
                  <div key={id} className="agent-chip">
                    <span className={`agent-ico ${id}`}>{agent.name[0]}</span>
                    <small>{agent.name}</small>
                  </div>
                )
              })}
            </div>
            {state.screen === 'desk' && (
              <div className="prompt-dock">
                <textarea
                  value={state.prompt}
                  onChange={(e) =>
                    setState((s) => ({ ...s, prompt: e.target.value }))
                  }
                  placeholder="Tell Claude how to trade..."
                  rows={7}
                />
                <button className="send" onClick={submitPrompt} aria-label="Enviar prompt">
                  ↑
                </button>
              </div>
            )}
            {state.screen === 'spinup' && (
              <div className="spinup">
                <div className="prompt-echo">{state.prompt}</div>
                <p className="spin-title">✳ Spinning up 7 GitHub agents...</p>
                <pre>
                  {state.spinLines.map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                </pre>
              </div>
            )}
          </section>
        )}

        {state.screen === 'wallet' && (
          <section className="screen wallet">
            <header className="topbar">
              <h1>Wallet</h1>
              <span className="addr">7xKp…9fQe · ficticia</span>
            </header>
            <div className="balance-card">
              <small>Perps wallet · USDC ficticio</small>
              <div className="big-balance">
                {balance.sign}${balance.whole}
                <span>.{balance.cents}</span>
              </div>
              <div className="wallet-meta">
                <span>Today +$0.00 · 0.00%</span>
                <span>Solana · sim</span>
              </div>
            </div>
            <div className="wallet-actions">
              <button className="deposit" onClick={() => go('deposit')}>
                <span>↓</span>
                Deposit
              </button>
              <button
                onClick={() =>
                  showToast('Retiro bloqueado: no hay fondos reales ni withdrawals.')
                }
              >
                <span>↑</span>
                Withdraw
              </button>
              <button onClick={() => showToast('Transferencia simulada no mueve fondos reales.')}>
                <span>⇄</span>
                Transfer
              </button>
              <button onClick={() => showToast('Historial vacío: aún no hay depósito ficticio.')}>
                <span>↺</span>
                History
              </button>
            </div>
            <div className="desk-panel">
              <div className="desk-head">
                <span>CLAUDE DESK · 7 AGENTS</span>
                <em>IDLE</em>
              </div>
              <div className="mini-agents">
                {AGENT_ORDER.map((id) => (
                  <span key={id} className={`agent-ico ${id}`}>
                    {id[0].toUpperCase()}
                  </span>
                ))}
              </div>
              <p>7 agents idle · waiting for funds</p>
            </div>
            <h3>Assets</h3>
            <div className="asset-row">
              <span className="coin">S</span>
              <div>
                <strong>USDC</strong>
                <small>USD Coin · Perps · ficticio</small>
              </div>
              <div className="right">
                0.00
                <small>$0.00</small>
              </div>
            </div>
          </section>
        )}

        {state.screen === 'deposit' && (
          <section className="screen deposit">
            <button className="back" onClick={() => go('wallet')}>
              ←
            </button>
            <p className="from">From Phantom · Solana · simulado</p>
            <div className="deposit-amount">
              ${depositInput}
              <small>to pump.fun perps · USDC ficticio</small>
            </div>
            <div className="quick">
              {['100', '146', '250', '500'].map((n) => (
                <button key={n} onClick={() => setDepositInput(n)}>
                  ${n}
                </button>
              ))}
            </div>
            <div className="keypad">
              {KEYS.map((key) => (
                <button key={key} onClick={() => pressKey(key)}>
                  {key}
                </button>
              ))}
            </div>
            <button
              className="primary"
              disabled={depositAmount <= 0}
              onClick={() => {
                setSlide(0)
                go('confirm')
              }}
            >
              Confirm deposit
            </button>
          </section>
        )}

        {state.screen === 'confirm' && (
          <section className="screen confirm">
            <button className="back" onClick={() => go('deposit')}>
              ←
            </button>
            <div className="sheet">
              <h2>Confirm deposit</h2>
              <div className="deposit-amount small">
                {depositAmount.toFixed(2)} USDC
                <small>≈ {money(depositAmount)} · simulación · llega al instante</small>
              </div>
              <dl>
                <div>
                  <dt>From</dt>
                  <dd>Phantom · 7xKp…9fQe · ficticia</dd>
                </div>
                <div>
                  <dt>To</dt>
                  <dd>pump.fun Perps · Claude</dd>
                </div>
                <div>
                  <dt>Network fee</dt>
                  <dd>0 · sin red real</dd>
                </div>
              </dl>
              <label className="slider">
                <span>Slide to confirm →</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={slide}
                  onChange={(e) => {
                    const value = Number(e.target.value)
                    setSlide(value)
                    if (value >= 96) confirmDeposit()
                  }}
                />
              </label>
              <button className="primary" onClick={confirmDeposit}>
                Confirmar depósito ficticio
              </button>
            </div>
          </section>
        )}

        {state.screen === 'deposited' && (
          <section className="screen center-screen">
            <div className="check">✓</div>
            <h2>Deposited {money(state.deposited)}</h2>
            <p>USDC ficticio · no hubo transferencia real</p>
            <div className="mini-agents wake">
              {AGENT_ORDER.map((id, i) => (
                <span
                  key={id}
                  className={`agent-ico ${id}`}
                  style={{ animationDelay: `${i * 90}ms` }}
                >
                  {id[0].toUpperCase()}
                </span>
              ))}
            </div>
            <p>7 agents waking up..</p>
          </section>
        )}

        {state.screen === 'perps' && chartMarket && (
          <section className="screen perps">
            <header className="topbar tight">
              <div>
                <div className="brand">
                  <span className="burst">✳</span> Claude Fable 5.2
                </div>
                <small>perps mode · simulación</small>
              </div>
              <button className="ghost-btn" onClick={() => setState(resetSimulation())}>
                Reiniciar
              </button>
            </header>
            <div className="ticker">
              {ticker.map((item) => (
                <span key={item}>{item} perps</span>
              ))}
            </div>
            <p className="via">
              Trading via pump.fun · 7 perps · 7 agents · {elapsedLabel(state.startedAt)} in
            </p>
            <p className={`feed-line ${state.feedStatus}`}>
              {state.feedStatus === 'loading' || state.feedStatus === 'idle'
                ? 'Cargando precios públicos en vivo…'
                : state.feedStatus === 'error'
                  ? state.feedError
                  : `Datos en vivo · ${state.feedSources || 'fuente pública'} · ${
                      state.feedUpdatedAt
                        ? new Date(state.feedUpdatedAt).toISOString().slice(11, 19)
                        : '--:--:--'
                    } UTC`}
              {state.feedStatus === 'partial' && state.feedError
                ? ` · ${state.feedError}`
                : ''}
            </p>
            <div className="equity-row">
              <div className={`big-balance ${pnl >= 0 ? 'up' : 'down'}`}>
                {balance.sign}${balance.whole}
                <span>.{balance.cents}</span>
              </div>
              <div className={`pnl-chip ${pnl >= 0 ? 'up' : 'down'}`}>
                {pnl >= 0 ? '+' : ''}
                {money(pnl).replace('$', '$')}
              </div>
            </div>
            <div className="stats-row">
              <span>
                in {money(state.deposited)} · {tradeCount} trades
                {openCount > 0 ? ` · ${openCount} open` : ''}
              </span>
              <span className="lev">
                {(
                  (openPosition?.notional ?? 0) / Math.max(equity, 1)
                ).toFixed(2)}
                x
              </span>
            </div>
            <div className="stats-row muted">
              <span>
                {pnl >= 0 ? '+' : ''}
                {money(pnl)} · {state.wins}W {state.losses}L
                {openPosition && openMarket
                  ? ` · ${openPosition.side.toUpperCase()} $${openMarket.ticker}`
                  : ''}
              </span>
              <span>{clock}</span>
            </div>

            <div className="chart-card">
              <div className="chart-head">
                <div>
                  <strong>
                    {chartMarket.name} {chartMarket.maxLev}x
                  </strong>
                  <small>
                    {chartMarket.source ?? 'sin fuente'} · 1m · paper
                    {chartMarket.sourced ? '' : ' · sin dato real'}
                  </small>
                </div>
                <div className="right">
                  {chartMarket.sourced
                    ? chartMarket.price > 100
                      ? chartMarket.price.toFixed(2)
                      : chartMarket.price.toPrecision(4)
                    : '—'}
                  <small className={chartMarket.changePct >= 0 ? 'up' : 'down'}>
                    {chartMarket.changePct >= 0 ? '↑' : '↓'}
                    {Math.abs(chartMarket.changePct).toFixed(2)}%
                  </small>
                </div>
              </div>
              <Chart market={chartMarket} position={openPosition} />
            </div>

            <div className="tape">
              {state.logs.slice(0, 3).map((log) => (
                <div key={log.id} className={log.tone}>
                  {log.text}
                </div>
              ))}
            </div>

            <div className="agents-panel">
              <div className="desk-head">
                <span>agents · working together</span>
                <em className={agentsLive ? 'on' : ''}>
                  {state.paused ? 'paused' : '7 running'}
                </em>
              </div>
              {state.agents.map((agent) => (
                <div key={agent.id} className="agent-line">
                  <span className={`agent-ico ${agent.id}`}>{agent.name[0]}</span>
                  <strong>{agent.name.toUpperCase()}</strong>
                  <span>{agent.action}</span>
                  <small>{agent.backend}</small>
                </div>
              ))}
            </div>

            {state.pauseReport && (
              <div className="pause-card">
                <strong>Pausa y reporte</strong>
                <p>{state.pauseReport}</p>
              </div>
            )}

            <div className="sim-tools">
              <p>Controles de simulación · dinero ficticio</p>
              <button
                onClick={() => setState((s) => forceDailyLoss(s))}
                disabled={state.paused}
              >
                Forzar pérdida diaria -6%
              </button>
              <button
                onClick={() => setState((s) => runScan(s))}
                disabled={state.paused || (state.feedStatus !== 'live' && state.feedStatus !== 'partial')}
              >
                Escanear ahora
              </button>
            </div>
          </section>
        )}

        {toast && <div className="toast">{toast}</div>}
        <p className="footer-note">
          Paper trading. Los resultados no son ganancias reales.
        </p>
      </div>
    </div>
  )
}
