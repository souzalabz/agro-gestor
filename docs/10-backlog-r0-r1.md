# Backlog R0 / R1 — AgroGestor

> Formato: épico → história → critérios de aceite · Esforço: P (≤3 dias), M (4–8 dias), G (>8 dias)
> Definição de pronto global no fim do documento.

## R0 — Fundação

### E0.1 Base técnica
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R0-01 | Como time, quero o projeto rodando com Next.js 15, TypeScript estrito e Tailwind v4 | `npm run dev` sobe; `npm run build` passa; lint sem erro; tema com tokens | P |
| R0-02 | Como time, quero banco local sem Docker e banco de produção no mesmo dialeto | PGlite em dev; Postgres em prod; mesma migration nos dois | M |
| R0-03 | Como time, quero migrações versionadas e idempotentes | `db:migrate` aplica pendentes e registra em `app_migration`; reexecução não altera nada | P |
| R0-04 | Como time, quero seed de demonstração | `db:seed` cria organização demo, 2 fazendas, 2 usuários; senha exibida no console | P |
| R0-05 | Como time, quero CI que bloqueia merge | lint, typecheck, testes e build em PR; falha impede merge | P |

### E0.2 Identidade e sessão
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R0-06 | Como produtor, quero criar conta com e-mail e senha | senha ≥ 8; e-mail único; cria usuário, organização trial, membership owner e fazenda inicial; entra direto no painel | M |
| R0-07 | Como usuário, quero entrar e sair | login inválido não revela se o e-mail existe; sessão de 30 dias; logout invalida sessão no banco | M |
| R0-08 | Como usuário, quero continuar logado | cookie httpOnly; sessão revogada no banco bloqueia acesso imediato | P |
| R0-09 | Como time, quero senha segura | scrypt com salt único; hash nunca logado; comparação em tempo constante | P |

### E0.3 Organização, equipe e convites
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R0-10 | Como owner, quero convidar alguém por e-mail com papel definido | convite pendente único por e-mail/org; link exibido uma vez; expira em 7 dias | M |
| R0-11 | Como convidado, quero aceitar o convite | exige login com o mesmo e-mail; cria membership ativa; respeita escopo de fazendas | M |
| R0-12 | Como owner, quero alterar papel de um membro | mudança auditada; não é possível rebaixar o último owner | M |
| R0-13 | Como owner, quero remover um membro | acesso revogado no próximo request; auditoria registrada; histórico preservado | P |
| R0-14 | Como usuário com 2 organizações, quero trocar de organização | seletor no shell; sessão guarda organização ativa; dados mudam sem logout | M |
| R0-15 | Como owner, quero restringir um membro a fazendas específicas | membro vê só as fazendas atribuídas; RLS bloqueia o resto | M |
| R0-16 | Como membro, quero sair de uma organização | owner não pode sair se for o último; demais podem | P |

### E0.4 Fazendas
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R0-17 | Como owner/admin, quero cadastrar fazenda | nome obrigatório; área opcional; nome único por org; erro claro | M |
| R0-18 | Como owner/admin, quero editar dados da fazenda | edição com `row_version`; conflito retorna mensagem | M |
| R0-19 | Como owner/admin, quero arquivar fazenda | soft delete; some das listas; dados preservados | P |
| R0-20 | Como equipe, quero ver a fazenda com indicadores básicos | área total, cidade/UF, número de membros com acesso | P |

### E0.5 Auditoria e painel
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R0-21 | Como owner, quero ver quem mudou o quê | últimas 100 ações da organização; ator, ação, recurso e data; sem PII sensível | M |
| R0-22 | Como usuário novo, quero um checklist de ativação | cadastrar fazenda, convidar equipe, completar perfil; progresso persistido | P |
| R0-23 | Como usuário, quero ver atividade recente no painel | 5 últimos eventos relevantes da minha organização | P |

### E0.6 Design system e acessibilidade
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R0-24 | Como time, quero componentes base reutilizáveis | botão, input, select, card, badge, tabela, alerta, estado vazio com estados de foco/erro/disabled | M |
| R0-25 | Como usuário de campo, quero usar com uma mão e no sol | alvos ≥ 44px; contraste AA; layout responsivo até 360px | M |
| R0-26 | Como usuário de teclado/leitor de tela, quero navegar | foco visível; labels associados; erros anunciados em `aria-live` | P |

### E0.7 Segurança e qualidade
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R0-27 | Como time, quero RLS ativa em todas as tabelas de tenant | teste prova isolamento A/B, escopo por fazenda, papéis e último owner | M |
| R0-28 | Como time, quero auditoria e change feed sem brecha | cliente não insere em `audit_log`; função SECURITY DEFINER com search_path fixo | P |
| R0-29 | Como time, quero documentação operacional | README com setup, comandos, credenciais demo e arquitetura em 1 página | P |

## R1 — Núcleo offline

### E1.1 Base offline
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R1-01 | Como usuário, quero instalar o app na tela inicial | manifest, ícones, splash, modo standalone; funciona offline após 1º acesso | M |
| R1-02 | Como usuário, quero abrir o app sem rede | shell e dados já baixados abrem em < 2 s; nada de tela branca | M |
| R1-03 | Como usuário, quero ver o estado da conexão | faixa offline clara e não intrusiva; some ao reconectar | P |
| R1-04 | Como time, quero banco local consistente | Dexie com tabelas espelhadas, índices por `farm_id`, migração de schema local versionada | M |

### E1.2 Sincronização
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R1-05 | Como usuário, quero registrar offline e não perder nada | outbox persistente; retry com backoff; sobrevive a fechar o app | G |
| R1-06 | Como time, quero push idempotente | reenvio do mesmo `client_mutation_id` retorna `duplicate`, sem duplicar linha | M |
| R1-07 | Como time, quero pull incremental | cursor `seq` por device; tombstones; full resync quando expirado | M |
| R1-08 | Como usuário, quero ver o que está pendente | contador por entidade e idade da mutação mais antiga | M |
| R1-09 | Como gestor, quero revisar conflitos | tela com versão local × servidor; escolher, mesclar ou descartar; decisão auditada | G |
| R1-10 | Como time, quero pacote offline por fazenda | download inicial com progresso; atualização incremental; ≤ 5 MB sem fotos | G |

### E1.3 Cadastros no campo
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R1-11 | Como agrônomo, quero cadastrar talhão | nome, área e cultura; funciona offline; aparece na lista imediatamente | M |
| R1-12 | Como gerente, quero cadastrar pasto e lote | vínculo pasto↔lote; capacidade em UA opcional | M |
| R1-13 | Como vaqueiro, quero cadastrar animal | brinco único por fazenda; categoria e sexo obrigatórios; busca por brinco | M |
| R1-14 | Como gerente, quero mover animals de lote | encerra vínculo anterior e abre novo; histórico preservado | M |

### E1.4 Operação de campo
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R1-15 | Como tratorista, quero apontar operação em 2 toques | talhão, tipo, área; salvar sem rede; campos avançados opcionais | G |
| R1-16 | Como agrônomo, quero registrar insumo aplicado | item, quantidade e dose; gera movimento de estoque no servidor | M |
| R1-17 | Como vaqueiro, quero registrar pesagem | animal/lote, peso, data; GMD calculado após sync; correção via novo evento | M |
| R1-18 | Como usuário, quero registrar diário com foto | texto + foto comprimida + geo opcional; upload em background | M |

### E1.5 Estoque no campo
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R1-19 | Como gerente, quero dar baixa de insumo | movimento append-only; saldo calculado; negativo sinalizado, não bloqueado | M |
| R1-20 | Como gerente, quero transferir entre depósitos | dois movimentos ligados; histórico íntegro | P |

### E1.6 Confiabilidade
| ID | História | Critérios de aceite | Esf. |
|---|---|---|---|
| R1-21 | Como time, quero testes de caos | 20 cenários automatizados; nenhuma perda de mutação | G |
| R1-22 | Como time, quero métricas de sync | fila, conflito, falha por código e tempo de sync em painel | M |
| R1-23 | Como suporte, quero diagnosticar o device do cliente | tela admin com último sync, versão e fila (sem dados sensíveis) | P |

## Definição de pronto (global)

Uma história só está pronta quando:

1. Critérios de aceite demonstrados (não apenas "codado").
2. Testes automatizados cobrindo o caminho feliz e ao menos um erro.
3. RLS verificada se tocar dado de tenant.
4. Funciona em 360 px, teclado e leitor de tela.
5. Funciona offline se for tela de campo.
6. Texto em pt-BR revisado (sem jargão de TI).
7. Auditoria registrada se alterar dado sensível.
8. Sem `console.log`, sem segredo, sem `any` injustificado.
9. Documentação atualizada (doc afetado ou ADR).
10. Nenhum arquivo importante removido.

## Fora do R0/R1 (registrado para não esquecer)

- Colheita e produtividade (R2)
- Sanidade com carreira e reprodução (R2)
- Financeiro e custo (R3)
- Relatórios e frota (R4)
- Billing e onboarding self-service (R5)
- Clima, satélite, contábil (R6)
