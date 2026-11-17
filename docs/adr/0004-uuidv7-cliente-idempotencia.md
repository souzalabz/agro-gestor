# ADR 0004 — IDs gerados no cliente e idempotência de mutações

- **Status:** aceito
- **Data:** 2026-11-17

## Contexto
No offline, o usuário cria registros sem servidor. Se o ID vier do servidor, a UI precisa esperar, e o vínculo entre entidades criadas offline (lote → animal → pesagem) fica impossível. Retry de rede também pode duplicar dados.

## Decisão
1. Todo ID é **UUID v7 gerado no cliente**, ordenável por tempo e sem coordenação.
2. Toda mutação carrega `client_mutation_id` (UUID v7) único por organização.
3. O servidor mantém `unique (org_id, client_mutation_id)` e a tabela `idempotency_key` para respostas repetidas.
4. Reenvio do mesmo `client_mutation_id` é tratado como sucesso idempotente (`duplicate`).

## Alternativas consideradas
1. **Serial/identity do banco** — simples, incompatível com criação offline.
2. **UUID v4** — funciona, mas sem ordenação temporal (pior para índices e cursores).
3. **ULID** — equivalente na prática; UUID v7 tem suporte crescente e tipo nativo no Postgres.

## Consequências
**Positivas:** criação offline sem espera; retry seguro; ordenação aproximada por tempo; facilita merge e diagnóstico.
**Negativas:** IDs longos em URLs e logs; necessidade de disciplina para nunca gerar ID no servidor em entidades sincronizáveis.

## Como reverter
Adotar ULID ou serial exigiria migração de chaves e reescrita do outbox. Custo alto e sem benefício claro.
