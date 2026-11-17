# ADR 0007 — Geo em JSONB (GeoJSON) no R1; PostGIS como opção futura

- **Status:** aceito
- **Data:** 2026-11-17

## Contexto
O R1 precisa desenhar o contorno de talhões e pastos. O ambiente de desenvolvimento usa PGlite (Postgres em WASM), que não traz PostGIS; exigir a extensão impediria rodar e testar localmente. No R1 não há consulta espacial (interseção, área exata, rota).

## Decisão
1. Guardar contorno como **GeoJSON em `jsonb`** (`boundary`), com bbox pré-calculado em colunas numéricas quando necessário.
2. Centro da fazenda em `latitude`/`longitude` numéricos.
3. Adiar PostGIS para quando houver consulta espacial real (R2+: sobreposição, área calculada, NDVI por pixel).
4. A migração para PostGIS será aditiva: coluna `geometry` derivada de `boundary`, com backfill.

## Alternativas consideradas
1. **PostGIS desde o início** — recursos completos, mas quebra o dev local sem Docker e adiciona dependência de extensão no provedor.
2. **Colunas de ponto apenas** — insuficiente para talhão.
3. **JSONB/GeoJSON** — portátil, suficiente para desenhar e calcular área aproximada no cliente/servidor (Turf ou fórmula geodésica).

## Consequências
**Positivas:** schema portátil (PGlite, Neon, Supabase, RDS); testes locais idênticos; sem extensão exótica.
**Negativas:** consultas espaciais exigem processamento em código; área do polígono é calculada, não validada pelo banco; migração futura necessária.

## Como reverter
Adicionar `geometry(Polygon,4326)` e backfill a partir do GeoJSON. Nenhuma tabela ou contrato muda de nome.
