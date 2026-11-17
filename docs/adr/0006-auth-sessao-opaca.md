# ADR 0006 — Autenticação por sessão opaca no R0

- **Status:** aceito
- **Data:** 2026-11-17

## Contexto
O R0 precisa de autenticação funcionando sem depender de provedor externo, cartão de crédito ou configuração de OAuth. O time é pequeno e o produto ainda não tem billing.

## Decisão
1. Senha com **scrypt** (salt único por usuário, parâmetros embutidos no hash).
2. Sessão **opaca** de 32 bytes aleatórios; o banco guarda apenas SHA-256.
3. Cookie `ag_session` (prefixo `__Host-` em produção), `httpOnly`, `secure`, `sameSite=lax`; 14 dias de inatividade e 30 dias absolutos.
4. Logout revoga a linha da sessão; troca de senha revoga todas as sessões do usuário.
5. Sem OAuth, sem magic link e sem MFA no R0.

## Alternativas consideradas
1. **Auth.js com credenciais** — boa integração, mas adiciona camada e conceitos sem ganho imediato.
2. **Clerk/Auth0** — rápido, porém dependência externa, custo e lock-in antes de validar o produto.
3. **Sessão opaca própria** — poucas linhas, auditável, zero dependência.

## Consequências
**Positivas:** controle total; revogação imediata; sem custo por usuário; fácil testar.
**Negativas:** precisamos implementar recuperação de senha, rate limit, MFA e, futuramente, SSO. Migração para provedor exige migrar hashes (ou forçar reset).

## Como reverter
Manter `app_user` como fonte de identidade e adicionar um provedor externo como método de login, criando sessão interna igual. Custo médio, sem impacto no domínio.
