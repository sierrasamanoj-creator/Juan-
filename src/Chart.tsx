import { useEffect, useRef } from 'react'
import type { Market, Position } from './types'

interface ChartProps {
  market: Market
  position: Position | null
}

export function Chart({ market, position }: ChartProps) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      const candles = market.candles
      if (candles.length < 2) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)'
        ctx.font = '12px Inter, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(
          market.sourced ? 'Esperando velas en vivo…' : 'Sin velas: feed no disponible',
          width / 2,
          height / 2,
        )
        return
      }
      const lows = candles.map((c) => c.l)
      const highs = candles.map((c) => c.h)
      const min = Math.min(...lows)
      const max = Math.max(...highs)
      const pad = (max - min) * 0.12 || market.price * 0.01
      const yMin = min - pad
      const yMax = max + pad
      const xOf = (i: number) => 10 + (i / (candles.length - 1)) * (width - 78)
      const yOf = (price: number) =>
        12 + ((yMax - price) / (yMax - yMin)) * (height - 28)

      ctx.strokeStyle = 'rgba(255,255,255,0.06)'
      ctx.lineWidth = 1
      for (let i = 0; i < 4; i += 1) {
        const y = 16 + i * ((height - 32) / 3)
        ctx.beginPath()
        ctx.moveTo(8, y)
        ctx.lineTo(width - 8, y)
        ctx.stroke()
      }

      ctx.beginPath()
      candles.forEach((candle, i) => {
        const x = xOf(i)
        const y = yOf(candle.c)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.strokeStyle = '#3dff8a'
      ctx.lineWidth = 2
      ctx.stroke()

      const lastX = xOf(candles.length - 1)
      const lastY = yOf(market.price)
      ctx.fillStyle = '#3dff8a'
      ctx.beginPath()
      ctx.arc(lastX, lastY, 3.5, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = 'rgba(255,255,255,0.45)'
      ctx.font = '10px Inter, sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(max.toFixed(market.price > 100 ? 2 : 4), width - 6, 16)
      ctx.fillText(min.toFixed(market.price > 100 ? 2 : 4), width - 6, height - 8)

      if (position && position.marketId === market.id) {
        const entryY = yOf(position.entry)
        ctx.setLineDash([4, 4])
        ctx.strokeStyle = 'rgba(255,255,255,0.28)'
        ctx.beginPath()
        ctx.moveTo(8, entryY)
        ctx.lineTo(width - 48, entryY)
        ctx.stroke()
        ctx.setLineDash([])
        const label = `${position.side.toUpperCase()} ${position.leverage}x`
        ctx.fillStyle = position.side === 'long' ? '#1f8f4e' : '#a33a3a'
        const tw = ctx.measureText(label).width + 12
        ctx.fillRect(width - tw - 52, entryY - 9, tw, 18)
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'left'
        ctx.fillText(label, width - tw - 46, entryY + 4)
      }
    }

    draw()
    const onResize = () => draw()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [market, position])

  return <canvas ref={ref} className="chart-canvas" aria-label={`Gráfico simulado de ${market.name}`} />
}
