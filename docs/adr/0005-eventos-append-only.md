# ADR 0005 — Eventos append-only e saldos derivados

- **Status:** aceito
- **Data:** 2026-11-17

## Contexto
Dois dispositivos podem registrar consumo de insumo offline. Se o cliente enviar "saldo = 80 kg", dois envios podem produzir saldo errado. O mesmo vale para pesagem, apontamento e movimentação de lote.

## Decisão
1. Fato de campo é **evento imutável**: pesagem, movimento de estoque, apontamento, movimentação de lote.
2. O cliente envia **quantidade/delta**, nunca saldo.
3. Saldos e indicadores são **views/consultas derivadas** (`stock_balance`, GMD, lotação).
4. Correção é novo evento (`corrects_id` em pesagem; `adjust` em estoque), nunca `UPDATE` destrutivo.

## Alternativas consideradas
1. **Saldo materializado no cliente e enviado** — sujeito a divergência e perda de confiança.
2. **Saldo materializado no servidor com trigger** — rápido para leitura, mas difícil de auditar e reconstruir.
3. **Eventos + views** — auditável, reconstruível, conflito quase zero.

## Consequências
**Positivas:** zero conflito em eventos; histórico completo; recálculo possível; auditoria natural.
**Negativas:** consultas de saldo agregam mais; necessidade de índices adequados; correções exigem UX clara ("estorno", não "editar").

## Como reverter
Materializar saldo como cache com invalidação por evento é possível e compatível com esta decisão.
