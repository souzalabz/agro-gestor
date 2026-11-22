# Plano de implementação — R0

> Status: pronto para execução · Base: arquitetura + SQL validado (`npm run db:verify`)
> Objetivo: entregar a fundação utilizável por uma fazenda piloto em 4–6 semanas de um dev sênior.

## 0. Premissas

1. Projeto Next.js 15 já criado neste diretório (scaffold oficial).
2. **Postgres** no runtime (VPS/Supabase); **PGlite** apenas nos testes automatizados.
3. O SQL canônico vive em `docs/db/` e é **validado no CI** por `npm run db:verify`.
4. Drizzle é usado para consultas tipadas; **migrações continuam em SQL** (runner próprio, não drizzle-kit), para manter RLS, triggers e grants explícitos.
5. Nenhum arquivo existente é removido. Evolução por migrations aditivas.

## 1. Estrutura de arquivos a criar

```
db/
  pg.ts             cliente pg (runtime) / PGlite tardio (testes), singleton, raw client
  schema.ts         definição Drizzle espelhando docs/db
  migrate.ts        runner: aplica docs/db/*.sql e registra em app_migration
  seed.ts           demonstração idempotente
lib/
  password.ts       scrypt (hash/verify, formato versionado)
  session.ts        token opaco, hash SHA-256, nome do cookie
  auth.ts           getSession, requireSession, requireRole (server-only)
  rbac.ts           matriz papel × ação + helpers de UI
  validation.ts     schemas Zod (auth, org, farm, invite)
  format.ts         data, área, moeda, telefone
server/services/
  auth.ts           signup, login, logout
  org.ts            criar/editar organização, trocar org ativa
  team.ts           convidar, aceitar, alterar papel, remover
  farm.ts           criar, editar, arquivar
components/
  ui/               button, input, label, select, card, badge, table, alert, empty
  app-shell.tsx     sidebar desktop + barra mobile + seletor de organização
app/
  page.tsx                       landing → redireciona se logado
  (auth)/login, (auth)/cadastro
  convite/[token]/page.tsx
  (app)/painel, fazendas, fazendas/[id], equipe, auditoria, configuracoes
  actions/          auth.ts, org.ts, team.ts, farm.ts
middleware.ts       presença de cookie (checagem real no layout)
tests/
  rls.test.ts       matriz de isolamento
  auth.test.ts      hash, sessão, expiração
.github/workflows/ci.yml
```

## 2. Etapas e critérios de aceite

### Etapa A — Banco (0,5–1 dia)
Arquivos: `db/pg.ts`, `db/migrate.ts`, `db/schema.ts`, `db/seed.ts`.

Aceite:
- `npm run db:migrate` aplica 0001 e 0002 e é idempotente.
- `npm run db:seed` cria organização demo, 2 fazendas, owner e vaqueiro; imprime credenciais.
- `npm run db:verify` continua verde.
- `db/schema.ts` compila e uma consulta simples (`select farms`) funciona tipada.
- `next.config.ts` inclui `serverExternalPackages: ['@electric-sql/pglite', 'pg']`.

### Etapa B — Autenticação (1–1,5 dia)
Arquivos: `lib/password.ts`, `lib/session.ts`, `lib/auth.ts`, `app/actions/auth.ts`, telas de login/cadastro, `middleware.ts`.

Aceite:
- Cadastro cria `app_user`, `organization` (trial), `membership` owner e fazenda inicial na mesma transação.
- Senha ≥ 8, e-mail único (case-insensitive), erro genérico no login.
- Cookie httpOnly, `sameSite=lax`, `secure` em produção; 14 dias de inatividade e 30 dias absolutos.
- Logout apaga a sessão no banco (não só o cookie).
- Rota protegida sem cookie → `/login?next=...`; sessão inválida → login.

### Etapa C — Equipe e convites (1,5 dia)
Arquivos: `server/services/team.ts`, `app/actions/team.ts`, `/equipe`, `/convite/[token]`.

Aceite:
- Convite único por e-mail/org, expira em 7 dias, link exibido uma vez.
- Aceite exige usuário logado com o mesmo e-mail.
- Alterar papel e remover membro são auditados; último owner bloqueado pelo banco.
- Escopo por fazenda: membro restrito vê só as fazendas atribuídas.
- Sair da organização disponível para não-owner.

### Etapa D — Fazendas (1 dia)
Arquivos: `server/services/farm.ts`, `app/actions/farm.ts`, `/fazendas`, `/fazendas/[id]`.

Aceite:
- Criar/editar/arquivar com validação e mensagens em pt-BR.
- Nome único por organização; conflito de versão tratado.
- Arquivar é soft delete; some das listas; dados preservados.

### Etapa E — Painel, auditoria e configurações (1 dia)
Aceite:
- Painel com contagem de fazendas/membros/hectares, checklist de ativação e 5 eventos recentes.
- Auditoria lista 100 últimas ações com ator, recurso e data (owner/admin).
- Configurações: editar organização e perfil; trocar organização ativa.

### Etapa F — Design system e acessibilidade (1 dia)
Aceite:
- Componentes com estados default/hover/focus/disabled/erro.
- Alvos ≥ 44 px; contraste AA; layout íntegro em 360 px.
- Navegação por teclado e `aria-live` nos erros de formulário.
- Nenhuma cor fora dos tokens do tema.

### Etapa G — Qualidade, CI e deploy (1 dia)
Aceite:
- `npm run lint`, `npm run build`, `npm run db:verify` e `npm test` verdes.
- CI em PR com cache e Postgres real (service container) além do PGlite.
- Preview de deploy por PR; migration roda antes do código.
- README com credenciais demo e roteiro de aceite.

## 3. Contrato de acesso a dados (inegociável)

```ts
// Leitura/escrita de tenant: RLS ativa
asUser(userId, async (tx) => { ... })

// Somente autenticação/bootstrap (signup, login, convite por token)
asService(async (tx) => { ... })
```

- `asUser` executa, na mesma transação: `set_config('app.user_id', $1, true)` + `set local role app_client`.
- Nenhum Client Component importa `db/` ou `server/`.
- Nenhuma consulta a dado de tenant fora de `asUser`, exceto o aceite de convite (lookup por token) e o login.

## 4. Variáveis de ambiente

| Variável | Obrigatória | Uso |
|---|---|---|
| `DATABASE_URL` | produção | Postgres gerenciado |
| `PGLITE_DIR` | não | diretório do banco local (padrão `.pglite`) |
| `APP_URL` | sim | links de convite e redirects |
| `NODE_ENV` | sim | cookie `secure`, logs |

Sessão opaca dispensa segredo de assinatura. Se o modelo mudar para JWT assinado, adicionar `SESSION_SECRET`.

## 5. Riscos de implementação

| Risco | Mitigação |
|---|---|
| PGlite divergir do Postgres de produção | CI roda migrations também contra Postgres real |
| PGlite quebrar o bundle do Next | `serverExternalPackages` + import dinâmico no server |
| Drift entre SQL canônico e schema Drizzle | teste que compara colunas de `information_schema` com o schema |
| Server Action usada como API pública | validação Zod + checagem de papel + RLS |
| Token de convite vazar em log | nunca logar URL completa; hash no banco; rotação de link |
| Sessão antiga continuar válida após remoção | revogar sessões do usuário ao remover membership |

## 6. Roteiro de aceite manual (executar antes de declarar R0 pronto)

1. Criar conta nova → entrar no painel, organização trial e 1 fazenda criadas.
2. Sair e entrar novamente; fechar navegador e reabrir (sessão persiste).
3. Convidar `gerente@teste.com` como `manager`; abrir link em janela anônima; aceitar.
4. Restringir o gerente à fazenda A; confirmar que a fazenda B não aparece.
5. Criar fazenda B como owner; confirmar que gerente continua sem vê-la.
6. Remover o gerente; confirmar que ele perde acesso imediatamente.
7. Abrir auditoria: convite, aceite, criação de fazenda e remoção registrados.
8. Tentar remover o único owner → erro claro.
9. Testar em 360 px, teclado e leitor de tela.
10. Rodar `npm run lint && npm run build && npm run db:verify`.

## 7. Definição de pronto do R0

- [ ] Critérios de saída de `docs/09-roadmap.md` atendidos.
- [ ] Isolamento multi-tenant provado por teste automatizado.
- [ ] Nenhum dado demo em produção; seed só em dev.
- [ ] Documentação atualizada (este plano + ADRs).
- [ ] Nenhum arquivo importante removido.

## 8. Próximo passo após o R0

Iniciar R1 pela dupla **migrator + `asUser` + PWA shell**, depois outbox e push idempotente. O protocolo já está especificado em `docs/03-sync-offline.md`.
