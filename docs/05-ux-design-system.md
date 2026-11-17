# Design system e UX — AgroGestor

> Status: vivo · Fase: R0 · Público: frontend, produto, QA
> Regra: toda tela nasce deste documento. Componente novo sem entrada aqui não entra no produto.
> Vocabulário obrigatório: o de `02-dominio.md` (fazenda, talhão, pasto, lote, pesagem, insumo, safra).

## 1. Princípios de UX de campo

O usuário registra em pé, no sol, com luva, pressa e sinal ruim. Cada princípio tem regra mensurável e teste.

| # | Princípio | Regra mensurável | Como testar |
|---|---|---|---|
| 1 | **Sol** | Texto principal ≥ 7:1; secundário ≥ 4,5:1; nenhuma informação só por cor; fundo `#FBFAF7` (não branco puro) contra ofuscamento | Tela a 100% de brilho, ao meio-dia, celular de 300 nits |
| 2 | **Luva** | Alvo ≥ 44×44 px; ação primária de campo 56 px; alvos vizinhos ≥ 8 px | Tocar com luva de raspa; contar erros em 10 tentativas |
| 3 | **Uma mão** | Ação primária no terço inferior; navegação na barra inferior; nenhum gesto obrigatório | Operar em pé, só com o polegar, sem girar a tela |
| 4 | **Celular antigo** | Funciona em 360×640; JS ≤ 120 KB gzip/rota; LCP ≤ 2,5 s em 4G; abrir offline ≤ 2 s | Aparelho de entrada real, cache limpo, 4G throttled |
| 5 | **Pressa** | Do painel ao registro: ≤ 2 toques + campos essenciais; ≤ 5 campos visíveis por etapa; gravar local < 100 ms | Cronometrar 5 registros seguidos com o produtor |
| 6 | **Offline é o padrão** | Nenhuma ação de campo depende de rede; nunca spinner bloqueante; confirmação local imediata | Modo avião do início ao fim da tarefa |
| 7 | **Confiança** | Toda linha mostra quando e quem; dado incerto é marcado; GMD ausente = `—`, nunca `0` | Conferir 3 registros com o gerente |
| 8 | **Erro recuperável** | Validação não apaga digitação; rascunho sobrevive a recarregar e a perder sinal | Preencher, derrubar a rede, enviar, recarregar |

Complementos: no máximo 3 níveis de informação por cartão; tabela nunca em mobile (vira lista de cartões); confirmação destrutiva só com ação explícita, nunca por swipe.

## 2. Tokens (Tailwind v4 `@theme`)

Verde = campo, ação e confiança. Neutros quentes (areia/pedra) evitam o cinza-azulado de ERP e cansam menos no sol. Estados usam matiz + ícone + texto.

```css
@theme {
  /* Primária — verde campo */
  --color-primary-50:#F0F7EE;  --color-primary-100:#DCEDDA; --color-primary-200:#BBDDB8;
  --color-primary-300:#8DC48A; --color-primary-400:#5DA65B; --color-primary-500:#3D8740;
  --color-primary-600:#2E6E33; --color-primary-700:#245A2A; --color-primary-800:#1C4721;
  --color-primary-900:#143318; --color-primary-950:#0A1F0D;
  /* Neutros quentes */
  --color-neutral-0:#FFFFFF;  --color-neutral-50:#FBFAF7;  --color-neutral-100:#F5F2EC;
  --color-neutral-200:#E9E4DA; --color-neutral-300:#D6CFC1; --color-neutral-400:#B0A796;
  --color-neutral-500:#8A8171; --color-neutral-600:#7A7264; --color-neutral-700:#5A5246;
  --color-neutral-800:#35312A; --color-neutral-900:#221F1A; --color-neutral-950:#14120F;
  /* Estados */
  --color-success-50:#EAF5EC;  --color-success-100:#CFE9D3; --color-success-600:#2E7D32;
  --color-success-700:#1F5C24; --color-warning-50:#FDF6E3;  --color-warning-100:#FBEBC4;
  --color-warning-500:#D99A00; --color-warning-700:#8A5A00; --color-danger-50:#FEF3F2;
  --color-danger-100:#FEE4E2;  --color-danger-600:#D92D20;  --color-danger-700:#B42318;
  --color-danger-900:#7A271A;  --color-info-50:#EAF6FA;     --color-info-100:#CDEAF3;
  --color-info-600:#0E6D8A;    --color-info-700:#0A566D;
  /* Semânticos — usar estes na UI, não os crus */
  --color-bg:#FBFAF7;             --color-surface:#FFFFFF;      --color-surface-sunken:#F5F2EC;
  --color-border:#E0DAD0;         --color-border-strong:#8A8171;
  --color-text:#221F1A;           --color-text-muted:#5A5246;   --color-text-soft:#7A7264;
  --color-text-disabled:#A8A093;  --color-focus:#245A2A;
}
```

| Token | Hex | Uso | Contraste |
|---|---|---|---|
| `primary-600` | `#2E6E33` | Fundo de botão primário | 6,2:1 com branco |
| `primary-700` | `#245A2A` | Link, ícone ativo, foco | 8,1:1 com branco |
| `text` | `#221F1A` | Texto e números | ≈15:1 sobre `bg` |
| `text-muted` | `#5A5246` | Rótulo secundário | 7,4:1 |
| `text-soft` | `#7A7264` | Placeholder, apoio | 4,5:1 |
| `border-strong` | `#8A8171` | Borda de campo (1.4.11) | 3,7:1 sobre branco |
| `warning-700` | `#8A5A00` | Alerta sobre `warning-50` | 5,5:1 |
| `danger-700` | `#B42318` | Erro e ação destrutiva | 6,6:1 com branco |
| `success-700` | `#1F5C24` | Confirmação sobre `success-50` | 7,2:1 |

Sem dark mode no R0/R1: uso diurno no campo, fundo claro de alto contraste. Tema escuro só após teste com produtor.

### 2.1 Tipografia

Uma família sem serifa, números tabulares, self-hosted com subset latino e `swap`.

```css
@theme {
  --font-sans: var(--font-inter), ui-sans-serif, system-ui, "Segoe UI", Roboto, Arial, sans-serif;
  --text-2xs:0.6875rem; --text-xs:0.75rem;  --text-sm:0.875rem; --text-base:1rem;
  --text-md:1.0625rem;  --text-lg:1.125rem; --text-xl:1.25rem;   --text-2xl:1.5rem;
  --text-3xl:1.875rem;  --text-4xl:2.25rem;
  --leading-tight:1.15; --leading-normal:1.45; --leading-relaxed:1.6;
  --font-weight-normal:400; --font-weight-medium:500; --font-weight-semibold:600; --font-weight-bold:700;
}
```

| Papel | Token | Peso | Onde |
|---|---|---|---|
| Título de tela | `text-2xl` / `tight` | 600 | Topo de página |
| Título de seção | `text-lg` | 600 | Cartão, grupo de formulário |
| Corpo | `text-md` mobile / `text-base` desktop | 400 | Texto corrido |
| Rótulo de campo | `text-sm` | 500 | Acima do input, sempre visível |
| Ajuda / erro | `text-sm` | 400 / 500 | Abaixo do campo |
| Número de destaque | `text-3xl` / `tight`, `tabular-nums` | 700 | Stat card, custo/ha, GMD |

Nunca abaixo de 12 px em leitura; nunca justificar; caixa-alta só em rótulo curto de 1–2 palavras. Campo de formulário usa `text-lg` (18 px) para evitar zoom no iOS.

### 2.2 Espaçamento, raios, sombras, movimento

```css
@theme {
  --spacing:0.25rem;          /* grade de 4 px */
  --spacing-touch:2.75rem;    /* 44 px — alvo mínimo */
  --size-control-sm:2.5rem;   /* 40 px — só desktop com mouse */
  --size-control:3rem;        /* 48 px — campo padrão */
  --size-control-lg:3.5rem;   /* 56 px — ação primária de campo */
  --radius-sm:0.375rem; --radius-md:0.625rem; --radius-lg:0.875rem; --radius-xl:1.25rem; --radius-full:9999px;
  --shadow-card:0 1px 2px rgb(34 31 26/.06), 0 1px 3px rgb(34 31 26/.08);
  --shadow-raised:0 2px 6px rgb(34 31 26/.08), 0 8px 20px rgb(34 31 26/.06);
  --shadow-overlay:0 12px 32px rgb(34 31 26/.16);
  --shadow-focus:0 0 0 3px #FBFAF7, 0 0 0 6px #245A2A;
  --ease-out-soft:cubic-bezier(.22,1,.36,1);  --duration-fast:120ms; --duration-base:180ms;
}
```

Profundidade vem de borda e superfície; sombra é discreta. `prefers-reduced-motion` desliga transições e skeletons animados.

| Breakpoint | Valor | Alvo |
|---|---|---|
| `sm` | 480 px | Celular grande, retrato |
| `md` | 768 px | Tablet, celular deitado |
| `lg` | 1024 px | Sidebar aparece; layout de escritório |
| `xl` | 1280 px | Tabelas largas, duas colunas |
| `2xl` | 1536 px | Conteúdo limitado a 1280 px, nunca esticado |

Mobile-first: CSS base é 360 px; desktop é aprimoramento. Leitura em 72 caracteres; formulário de campo em largura total.

## 3. Inventário de componentes

Todos em `components/ui/`, server-first, `cn()` para variação, sem biblioteca de UI externa.

| Componente | Variantes | Estados obrigatórios | Regras |
|---|---|---|---|
| **Botão** | `primary`, `secondary`, `ghost`, `danger`, `link`; `sm` 40 (desktop), `md` 48, `lg` 56 | default, hover, active, focus-visible, disabled, loading | 1 primário por tela; loading com "Salvando…" e mesma largura; ícone 20 px; ícone sozinho exige `aria-label` |
| **Input** | texto, número, data, busca, senha | default, focus, preenchido, erro, disabled, readonly | `text-lg`, `inputmode` e `autocomplete` corretos, unidade à direita (kg, ha, @); erro via `aria-describedby` |
| **Label** | padrão, obrigatório, com unidade | — | Sempre visível, `htmlFor` obrigatório; opcional marcado "(opcional)", não asterisco solto |
| **Select** | nativo (mobile), combobox com busca (>12 itens) | default, aberto, erro, disabled, vazio | Nativo no celular; busca por digitação em talhão, lote e animal |
| **Textarea** | padrão, com contador | default, foco, erro, limite próximo | 4 linhas; contador só nos últimos 20% do limite |
| **Card** | `surface`, `sunken`, `outline`, `danger` | default, selecionado, desabilitado | Raio `lg`, padding 16/20; cartão inteiro clicável só com alvo claro |
| **Badge de papel** | `owner`, `admin`, `manager`, `agronomist`, `field_worker`, `finance`, `readonly` | — | Proprietário, Administrador, Gerente, Agrônomo, Operador de campo, Financeiro, Consulta |
| **Badge de status** | `pendente`, `enviando`, `sincronizado`, `conflito`, `rascunho`, `inativo` | — | Texto + ícone, nunca só cor; `conflito` é sempre acionável |
| **Tabela** | padrão, compacta (desktop), lista-cartão (mobile) | carregando, vazia, erro, linha selecionada | Sem scroll horizontal no celular; `<th scope>`; ordenação com ícone |
| **Alerta** | `info`, `success`, `warning`, `danger` | estático, dispensável | Ícone + título + ação; nunca substitui erro de campo |
| **Toast** | `success`, `error`, `info` | entrada, saída, com "Desfazer" | Inferior no mobile; sucesso 6 s, erro persiste; 1 por vez; `aria-live="polite"` |
| **Estado vazio** | primeira vez, busca sem resultado, sem permissão, erro | — | Título + 1 frase + ação; nunca só "Nenhum item" |
| **Stat card** | número, número + variação, número + unidade | carregando, sem dado (`—`), erro | Valor `text-3xl`, unidade explícita (sc/ha, @, kg/dia); ausência ≠ zero |
| **Avatar** | imagem, iniciais, fallback | — | 32/40/48; iniciais com contraste ≥ 4,5:1; `alt` vazio se o nome está ao lado |
| **Menu** | dropdown, sheet mobile, contextual | aberto, fechado, item desabilitado | Esc e clique fora fecham; foco volta ao gatilho; itens ≥ 44 px |
| **Confirmação destrutiva** | padrão, digitar nome (só excluir organização) | — | Diz o que se perde e se é reversível; foco inicial em "Cancelar"; nunca `confirm()` |
| **Indicador de sync** | ícone compacto, pílula com contador | sincronizado, enviando, pendente, offline, conflito | Sempre com texto acessível; clique abre detalhe |
| **Faixa offline** | topo fixo, inline em formulário | offline, reconectado | "Sem sinal. Seus registros ficam salvos no celular." |
| **Skeleton** | linha, cartão, tabela | — | Só após 300 ms; forma do conteúdo final; nunca spinner de tela inteira |
| **Breadcrumb** | completo, truncado | — | `nav aria-label="Você está em"`; último sem link; mobile só o nível pai |

## 4. Acessibilidade (WCAG 2.2 AA)

- **Contraste:** texto ≥ 4,5:1; grande ≥ 3:1; borda de campo e ícone funcional ≥ 3:1. `text-soft` é o piso, nunca `neutral-500` para texto.
- **Foco:** anel `shadow-focus`, nunca `outline:none`; foco não pode ficar sob barra fixa (2.4.11) — `scroll-margin-bottom: 96px`.
- **Teclado e alvos:** tudo alcançável por Tab, ordem visual, Esc fecha camada, foco preso em diálogo e devolvido ao gatilho, link "pular para o conteúdo"; alvo mínimo 44 px (2.5.8 pede 24; dobramos), exceção só em tabela de desktop.
- **Formulários:** `label` associado, `required` + texto, erro abaixo do campo com `aria-describedby`, resumo de erros no topo com links, `aria-live="assertive"` no resumo e `polite` no contador. A mensagem diz o que houve e como corrigir, sem culpar: "Informe a data da pesagem."
- **Autenticação (3.3.8):** permitir colar senha, botão mostrar senha, sem teste cognitivo, sem bloquear gerenciador; `autocomplete` correto.
- **Entrada redundante (3.3.7):** não repetir dado; e-mail do convite já vem preenchido.
- **Zoom e movimento:** funciona a 200% e com espaçamento ampliado (1.4.12); `prefers-reduced-motion` desliga animação; sem parallax ou autoplay.
- **Leitor de tela:** ícone decorativo `aria-hidden`; tabela com cabeçalho; status de sync em região viva; `lang="pt-BR"`.
- **Datas:** por extenso quando houver dúvida ("12 de mar. de 2026"), não só `12/03`.

## 5. App shell

```
DESKTOP (≥1024)
┌────────────┬──────────────────────────────────────────────┐
│ AgroGestor │ São Bento ▾   [Buscar]        [Sincronizado]│
│ Santa Rita▾├──────────────────────────────────────────────┤
│ Painel     │ Início / Fazendas / Talhão 7      (MS) Maria│
│ Fazendas   ├──────────────────────────────────────────────┤
│ Equipe     │ Conteúdo (máx. 1280 px)                      │
│ Auditoria  │                                              │
│ Ajustes    │                                              │
└────────────┴──────────────────────────────────────────────┘
Sidebar 264 px, colapsa para 72 px (ícones com tooltip).

MOBILE (<1024)
┌──────────────────────────────┐
│ ☰  São Bento ▾       (MS) ⚙ │  header 56 px, sticky
├──────────────────────────────┤
│ ⚠ Sem sinal — 3 salvos       │  faixa só quando offline
├──────────────────────────────┤
│  Conteúdo (padding 16)       │
├──────────────────────────────┤
│ 🏠     🌱      ➕      👥    │  barra 64 px + safe-area
│Painel Campo Registrar Mais   │  alvos ≥ 56 px
└──────────────────────────────┘
"Mais" abre sheet: Fazendas, Equipe, Auditoria, Ajustes, Ajuda, Sair.
```

- **Seletor organização/fazenda:** nome curto, nunca ID. Trocar mantém a rota quando possível. Com uma só fazenda, vira texto, não dropdown.
- **Menu de usuário:** nome, e-mail, papel, "Meu perfil", "Sair". Sair avisa se há rascunho ou pendência ("2 registros ainda não enviados").
- **Breadcrumb:** até 3 níveis; mobile mostra "‹ Fazendas".
- **Sempre visível:** indicador de sync no header; nunca esconder offline atrás de menu.
- **Permissão:** item sem acesso não aparece (não fica cinza); rota por URL mostra "sem permissão" com caminho de volta.

## 6. Fluxos e wireframes

### 6.1 Cadastro

```
AgroGestor
Comece pela sua fazenda
Seu nome   [ Maria Souza        ]
E-mail     [ maria@fazenda.com  ]
Senha      [ ••••••••      👁  ]  (mín. 8)
Organização[ Fazenda São Bento  ]
[        Criar conta         ]  56 px
Já tem conta? Entrar · Termos
```
Uma coluna, 4 campos, termos visíveis. Erro no campo, nunca em toast. Ao criar, cai no painel com checklist — nunca em tela vazia.

### 6.2 Login

```
AgroGestor — Entrar
E-mail [ maria@fazenda.com.br ]
Senha  [ ••••••••        👁 ]
[          Entrar          ]
Esqueci a senha · Ainda não tem conta? Criar
```
Credencial errada: "E-mail ou senha não conferem" (não revela cadastro). Mantém e-mail, limpa senha, foco na senha.

### 6.3 Aceite de convite

```
Convite para Fazenda São Bento
Maria convidou você como Gerente
Fazendas: São Bento, Retiro · até 20/11/2026
[      Aceitar convite      ]
[      Recusar              ]
```
Mostra organização, papel e fazendas **antes** do aceite. Expirado: explica e oferece "Pedir novo convite". Logado com outro e-mail: aviso e opção de trocar de conta.

### 6.4 Painel com checklist

```
Olá, Maria · São Bento ▾
┌──────────────────────────────────────┐
│ Comece por aqui              2 de 4  │
│ ██████████░░░░░░░░░░                │
│ ✓ Criar a fazenda                    │
│ ✓ Convidar a equipe                  │
│ ○ Cadastrar talhões e pastos [Fazer] │
│ ○ Registrar a 1ª operação            │
└──────────────────────────────────────┘
Área 1.240 ha · Efetivo 480 cab. · Pendências 3
Atividade: Pesagem Lote 4 · João · 12/11 14:20
```
Checklist só para quem pode executar; cada item leva ao fluxo. Concluído usa ✓ + texto, não só verde.

### 6.5 Fazendas — lista, criação e edição

```
LISTA                            CRIAR / EDITAR
┌──────────────────────────┐    ┌────────────────────────────┐
│ Fazendas        [+ Nova] │    │ ‹ Fazendas                 │
│ [Buscar fazenda]         │    │ Nova fazenda               │
│ ┌──────────────────────┐ │    │ Nome *                     │
│ │ São Bento      Ativa │ │    │ [ São Bento              ] │
│ │ 820 ha · 6 talhões   │ │    │ Município / UF             │
│ │ 4 lotes · 12 pessoas›│ │    │ [ Barreiras / BA     ▾  ]  │
│ └──────────────────────┘ │    │ Área total (ha)            │
│ ┌──────────────────────┐ │    │ [ 820,00             ha ]  │
│ │ Retiro         Ativa │ │    │ Fuso horário               │
│ │ 420 ha · 2 talhões   │ │    │ [ America/Bahia      ▾  ]  │
│ └──────────────────────┘ │    │ [    Salvar fazenda     ]  │
└──────────────────────────┘    └────────────────────────────┘
```
Cartões no mobile, tabela no desktop. Excluir fazenda só owner, com aviso do que fica inacessível; soft delete. Soma de áreas acima do total: alerta, não bloqueio.

### 6.6 Equipe — membros e convites

```
┌────────────────────────────────────────────┐
│ Equipe                         [Convidar]  │
│ [Todos ▾] [Todas as fazendas ▾]  12 membros│
│ (MS) Maria  maria@…   Proprietário  Todas  │
│ (JC) João   joao@…    Operador      Retiro │
│ (AL) Ana    ana@…     Financeiro    Todas  │
│ Convites pendentes                         │
│ · pedro@… Gerente · expira 20/11           │
│                     [Reenviar] [Cancelar]  │
└────────────────────────────────────────────┘

┌──────────────────────────────┐
│ Convidar para São Bento   ✕  │
│ E-mail *                     │
│ [ pedro@fazenda.com.br     ] │
│ Papel *  [ Gerente      ▾ ]  │
│ Acesso às fazendas           │
│ ☑ São Bento   ☐ Retiro       │
│ ( ) Todas as fazendas        │
│ [    Enviar convite      ]   │
└──────────────────────────────┘
```
Bloquear rebaixar/remover o último owner: "A organização precisa de pelo menos um proprietário". Mudança de papel confirma com antes/depois e é auditada.

### 6.7 Auditoria

```
Auditoria
[Período ▾] [Pessoa ▾] [Tipo ▾]  [Exportar CSV]
┌──────────────────────────────────────────────┐
│ Quando       Quem    O que             Onde  │
│ 12/11 14:20  Maria   Papel: João     Equipe  │
│                      Operador→Gerente    ›   │
│ 11/11 09:05  Maria   Criou fazenda   Retiro  │
└──────────────────────────────────────────────┘
312 eventos                         [Carregar mais]
```
Somente leitura (inclusive `finance`, salvo regra própria). Detalhe em sheet com antes/depois, dispositivo e horário da fazenda com fuso.

### 6.8 Configurações e perfil

```
Ajustes
Meu perfil | Organização | Fazendas | Acesso
─────────────────────────────────────────────
Nome      [ Maria Souza                  ]
E-mail    maria@fazenda.com.br (login)
Avisos    ☑ WhatsApp  ☑ E-mail  ☐ Nada
[         Salvar alterações          ]
Senha     [ Alterar senha ]
── Zona de risco ────────────────────────────
Excluir organização (só proprietário)
[ Excluir organização ] → exige digitar nome
```
Aba "Acesso" lista dispositivos e "Sair de todos". Trocar e-mail confirma no endereço novo. Exclusão explica exportação e prazo, e nunca é o botão mais visível.

## 7. Conteúdo e microcopy (pt-BR)

**Tom:** direto, respeitoso, de campo para campo. Trata por "você", explica o efeito da ação, não a mecânica. Sem humor em erro, sem exclamação em confirmação.

| Situação | Escreva | Evite |
|---|---|---|
| Ação primária | "Salvar fazenda", "Registrar pesagem" | "Submeter", "Confirmar", "OK" |
| Sucesso | "Pesagem registrada. 3 aguardam envio." | "Sucesso!", "Operação realizada com sucesso" |
| Erro de campo | "Informe a data da pesagem." | "Campo obrigatório", "Invalid input" |
| Erro de sistema | "Não foi possível salvar agora. Seus dados estão no celular e vão quando o sinal voltar." | "Erro inesperado", "Tente mais tarde" sem ação |
| Vazio | "Nenhuma fazenda ainda. Cadastre a primeira para começar." + botão | "Nenhum resultado", "Lista vazia" |
| Offline | "Sem sinal. Você pode continuar registrando." | "Você está offline", "Network error" |
| Destrutivo | "Excluir a fazenda Retiro? Ela sai da lista; o histórico fica guardado por 90 dias." | "Tem certeza?" sem consequência |
| Convite | "Convite enviado para pedro@… Válido por 7 dias." | "Usuário criado" |
| Permissão | "Seu acesso permite ver, mas não alterar." | "Acesso negado", "403" |
| Pendência | "3 registros aguardam envio" | "3 itens no outbox" |

**Fórmulas:** erro = o que aconteceu + o que fazer + como preservar o trabalho. Vazio = por que está vazio + próxima ação. Botão = verbo específico do objeto, igual ao título do fluxo.

**Proibidas na interface:** entidade, registro (como linha), recurso, CRUD, payload, outbox, sync, conflito (usar "precisa de atenção"), dashboard ("painel"), login ("entrar"), input, submit, tenant, workspace, bug, "Ops!", "Desculpe o transtorno".

**Números:** unidade explícita (`1.240 ha`, `480 kg`, `18,5 @`, `62 sc/ha`, `R$ 1.250,00`); vírgula decimal, ponto de milhar; peso 1 decimal, área 2, dinheiro com centavos; GMD ausente = `—`.

## 8. Padrões de offline

| Estado | Rótulo | Visual | Ação |
|---|---|---|---|
| Pendente | "Salvo no celular" | `neutral-600` + celular | Nenhuma; envio automático |
| Enviando | "Enviando…" | `info-600` + seta (reduced motion) | Nenhuma |
| Sincronizado | "Enviado" | `success-700` + ✓ | Nenhuma |
| Offline | "Sem sinal" | `neutral-700` + nuvem cortada | Nenhuma |
| Conflito | "Precisa de atenção" | `warning-700` + triângulo | Abre revisão |

- **Contador:** pílula "3 aguardando envio"; zero não aparece; acima de 99 vira "99+"; ao reconectar, "Enviando 3 registros" e some. `aria-live="polite"`.
- **Faixa offline:** aparece quando `navigator.onLine` é falso ou o último push falhou; some 2 s após reconectar; nunca bloqueia conteúdo.
- **Formulário sem rede:** salva local ao tocar em "Registrar", fecha e confirma "Salvo no celular". Não bloqueia por dependência remota; usa o pacote offline. Faltando referência: avisa antes ("Talhões ainda não baixaram. Conecte para atualizar.").
- **`occurred_at`:** capturado no toque, exibido como "registrado agora"; se o envio for depois, mostra "enviado em".
- **Sair com pendência:** informa quantos faltam e oferece "Sair mesmo assim"; nunca bloqueio silencioso.
- **Nunca:** última escrita vence silenciosa; apagar registro local após falha; mostrar "sincronizado" sem confirmação do servidor.

```
REVISÃO DE CONFLITO
┌────────────────────────────────────────┐
│ Precisa de atenção                  ✕  │
│ 1 de 2 · Talhão 7 — nome em dois lugares│
│ Este celular: "Talhão 7 - Milho"       │
│ 12/11 08:10 · João                     │
│ No sistema:   "Talhão 07"              │
│ 12/11 09:40 · Ana                      │
│ [ Manter sistema ] [ Usar este celular ]│
│ [ Editar e resolver ]                  │
│ Nada é sobrescrito sem você escolher.  │
└────────────────────────────────────────┘
```
Eventos imutáveis (pesagem, movimento, apontamento) não conflitam: só deduplicam. A revisão é exclusiva de cadastros versionados.

## 9. Performance e percepção

| Item | Orçamento |
|---|---|
| JS por rota (gzip) | auth 90 KB · painel 120 KB · listas 150 KB · formulário 170 KB |
| CSS | ≤ 40 KB gzip, sem biblioteca de UI |
| LCP (4G) | ≤ 2,5 s |
| Interação | resposta visual ≤ 100 ms; gravação local < 100 ms |
| Fonte | 1 família, subset latino, ≤ 60 KB, `swap`; imagem AVIF/WebP, thumb 200 px, foto 1.600 px, `lazy`, `width`/`height` |

- **Server Components por padrão**; client só com estado, evento ou API do navegador. Lista grande pagina no servidor. Sem biblioteca de gráfico no R1: número e lista primeiro, gráfico em SVG próprio sob demanda.
- **Skeleton** com a forma do conteúdo após 300 ms; nunca sobre dado em cache local (offline mostra dado, não skeleton).
- **Otimismo:** grava local, confirma na hora e marca pendente; falha reverte com mensagem e mantém o formulário. Nunca em ação financeira ou destrutiva.
- **Percepção:** botão responde ao toque, header não pisca, zero layout shift, prefetch só de rota provável, sem toast para o que já está visível.

## 10. Anti-padrões proibidos

1. Modal sobre modal; sheet que abre outro sheet.
2. Formulário de campo com mais de uma tela de rolagem para o essencial.
3. Ação destrutiva sem confirmação ou com confirmação genérica.
4. Esconder offline, pendência ou conflito atrás de menu.
5. `outline:none` ou foco apenas por borda sutil.
6. Texto < 12 px, placeholder como único rótulo, ícone sem nome acessível.
7. Cor sozinha indicando status (verde/vermelho sem ícone e texto).
8. Spinner de tela inteira bloqueando navegação.
9. Tabela com scroll horizontal no celular; hambúrguer como única navegação.
10. Ação só no hover; alvo < 44 px.
11. Última escrita vence silenciosa; perder rascunho ao errar validação.
12. `0` onde o dado não existe (GMD, custo, saldo não conferido).
13. Jargão de TI ou ERP na interface (lista da seção 7).
14. Tela em branco sem explicação e sem ação.
15. Biblioteca de UI pesada, pacote de ícones inteiro, CSS-in-JS.
16. Copiar layout, cor ou nome de concorrente; identidade própria, verde de campo e neutros quentes.

## 11. Aceite de tela

Toda tela prova: estados vazio/carregando/erro/sem permissão; 360 px, offline, uma mão e teclado; alvos ≥ 44 px, foco visível, labels e erro associados; contraste e status nunca só por cor; microcopy da seção 7; JS no orçamento e nenhuma chamada ao banco no cliente; gravação local antes da rede.
