# Claude Fable 5.2 · simulación de paper trading

Demo móvil de un desk de 7 agentes sobre perps de pump.fun. **Todo el dinero es ficticio.**

No conecta wallets reales, no pide seed phrases ni claves privadas, no deposita USDC real y no envía órdenes a ningún exchange.

## Flujo

1. Conectar `pump.fun Perps` (simulado).
2. Enviar el prompt de los 7 agentes.
3. Depositar USDC ficticio (el video usaba 146).
4. Ver el dashboard de perps: gráfico, logs y balance de paper trading.

## Datos de mercado

Los precios, velas y fills de paper usan fuentes públicas de solo lectura:

- BTC, ETH, SOL, HYPE, ZEC, XRP, DOGE, BONK, WIF, PEPE: Binance spot (`data-api.binance.vision`), con Coinbase spot de respaldo.
- NVIDIA: biquote NVDA.
- Funding de Tide: Hyperliquid, cuando está disponible.

La UI muestra la fuente y la hora UTC. Si el feed falla, la app lo dice y no inventa precios.

## Reglas de la simulación

- Long o short, apalancamiento máximo 40x (y el tope de cada mercado).
- Máximo 40% del equity ficticio por trade.
- Stop-loss a -2% en cada posición.
- Take profit entre +3% y +6%.
- Si la pérdida diaria llega a -6%, los agentes se pausan y reportan.

El reloj de escaneo está acelerado (unos 8 segundos por ciclo) para poder ver trades en el navegador; el prompt sigue hablando de 15 minutos.

## Desarrollo

```bash
npm install
npm run dev
npm run check:engine
npm run build
```
