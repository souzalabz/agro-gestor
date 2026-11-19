# Testes de caos — R1

> Status: **15 dos 20 cenários automatizados** · Executados em `npm test`
> Harness: Postgres real em WASM (PGlite) para servidor/RLS e `fake-indexeddb` para o cliente offline.

## Como rodar

```bash
npm test
```

Arquivos:

- `tests/chaos.test.ts` — servidor: idempotência, cursor, permissão, lote parcial, relógio.
- `tests/offline-chaos.test.ts` — cliente: migração local, persistência da fila, falha de rede, concorrência, logout.
- `tests/sync.test.ts` — conflito de edição e isolamento entre tenants.

## Matriz dos 20 cenários

| # | Cenário | Status | Onde está | Observação |
|---|---|---|---|---|
| C01 | Modo avião ao gravar | ✅ | `offline-chaos` C01/C17 | Fila mantida e enviada ao voltar |
| C02 | Sync interrompido no push | ✅ | `chaos` C02/C03/C04 | Reenvio idempotente |
| C03 | Timeout após commit | ✅ | `chaos` C02/C03/C04 | Resposta perdida + retry = `duplicate` |
| C04 | Push repetido 5× | ✅ | `chaos` C02/C03/C04 | Uma única linha no banco |
| C05 | Dois aparelhos, mesma pesagem | ❌ | — | Sem chave natural (animal + minuto); ver lacunas |
| C06 | Dois aparelhos no mesmo cadastro | ✅ | `sync` conflito | `conflict` + revisão humana |
| C07 | Relógio 3 dias adiantado | ⚠️ | `chaos` C07 | Aceito; falta flag `clock_suspect` |
| C08 | Troca de fuso no meio do dia | ❌ | — | Depende do “dia operacional” no cliente |
| C09 | Fechar aba com fila cheia | ✅ | `offline-chaos` C09 | Fila persiste no IndexedDB |
| C10 | Recarregar durante pull | ✅ | `chaos` C10 | Cursor por página, sem buraco |
| C11 | Storage cheio | ❌ | — | `fake-indexeddb` não simula quota |
| C12 | Permissão revogada no sync | ✅ | `chaos` C12/C13 | `FORBIDDEN` após remover membership |
| C13 | Fazenda fora do escopo | ✅ | `chaos` + `sync` | RLS bloqueia leitura e escrita |
| C14 | Troca de organização com fila | ❌ | — | Fila é por dispositivo; falta teste de isolamento por org |
| C15 | Cursor expirado (90 dias) | ❌ | — | `410 CURSOR_EXPIRED` ainda não implementado |
| C16 | Dois usuários no mesmo device | ✅ | `offline-chaos` C16 | Logout limpa fila e espelho |
| C17 | 5xx persistente | ⚠️ | `offline-chaos` C01/C17 | Fila sobrevive, mas sem backoff/dead letter |
| C18 | Servidor reinicia no meio do lote | ✅ | `chaos` C18 | Item inválido não derruba os válidos |
| C19 | Dois gatilhos simultâneos | ⚠️ | `offline-chaos` C19 | Single-flight no mesmo contexto; abas diferentes não têm leader election |
| C20 | Migration do schema local | ✅ | `offline-chaos` C20 | v3 → v13 preserva dados e cria stores |

Legenda: ✅ automatizado · ⚠️ automatizado parcialmente · ❌ lacuna conhecida.

## Lacunas e plano

### C05 — pesagem duplicada entre dois aparelhos
Hoje a deduplicação é por `client_mutation_id`. Dois aparelhos que registram o mesmo fato geram ids diferentes e ambas as linhas entram.
**Proposta:** chave natural `(org_id, animal_id, date_trunc('minute', measured_at))` com índice parcial que ignora correções (`corrects_id is null`) e motivo explícito. Exige migration e decisão de produto sobre re-pesagem no mesmo minuto.

### C08 — fuso e dia operacional
O cliente grava ISO UTC; “dia operacional” da fazenda ainda não é usado em relatórios/filtros.
**Proposta:** derivar o dia com `farm.timezone` em funções puras e testar virada de dia (BRT → UTC).

### C11 — storage cheio
Testar exige um IndexedDB com quota controlada ou browser real.
**Proposta:** Playwright com `storage.estimate` mockado e política de expurgo (§2.3 do doc de sync).

### C14 — troca de organização com fila
A fila atual é única por dispositivo e cada mutação carrega `org_id`. Falta provar que itens de A não são enviados como B.
**Proposta:** teste de integração com duas organizações e pausa da fila por org.

### C15 — cursor expirado
`410 CURSOR_EXPIRED` está especificado, mas o servidor ainda não calcula a janela de retenção.
**Proposta:** se `since < min(seq) - 1` da organização, responder `410`; cliente zera o cursor e faz full resync.

## Roteiro manual para as lacunas

1. **C05:** dois celulares, mesmo animal, pesagem no mesmo minuto → hoje entram duas pesagens; confirmar comportamento e decidir regra.
2. **C08:** trocar fuso do aparelho no meio do dia → conferir data exibida no diário e na operação.
3. **C11:** preencher o storage do navegador → conferir mensagem, expurgo de fotos e integridade da fila.
4. **C14:** criar fila em A, trocar para B, sincronizar → conferir que nada de A é enviado como B.
5. **C15:** simular cursor com 91 dias → hoje ainda retorna dados; validar após implementar o 410.

## Regra para novos cenários

Todo cenário novo deve entrar em `tests/chaos.test.ts` (servidor) ou `tests/offline-chaos.test.ts` (cliente) com nome iniciando por `Cxx:` e atualizar esta matriz.
