# Backlog R2 / R3 / R4 — AgroGestor

> Formato: épico → história (persona, narrativa, aceite, esforço, dependência) · Esforço: **P** (≤3 dias), **M** (4–8 dias), **G** (>8 dias)
> **P1** = sem ela o release não fecha · **P2** = importante, pode entrar no fim do release · **P3** = pode ficar para depois (marcada também em "O que pode ficar para depois").
> **Offline:** *sim* = grava sem rede e sobe depois · *leitura* = consulta o que já foi baixado, escrita exige sinal · *não* = exige sinal.
> **Conflito:** eventos imutáveis (pesagem, movimento, aplicação, colheita) deduplicam por `client_mutation_id`; cadastro versionado nunca é sobrescrito (409 → `sync_conflict`, ver `03-sync-offline.md` §7). A coluna só registra o que é **específico** da história.
> Entidades conforme `02-dominio.md` §7. Nenhuma história técnica existe sem valor percebido; quando é inevitável, está marcada **[habilitador]**.

## R2 — Operação completa

**Objetivo:** fechar uma safra e um lote com custo e resultado. **Saída:** agrônomo fecha a safra 25/26 e gerente fecha um lote de engorda sem planilha paralela.
**Depende de:** R1 fechado (cadastros, apontamento, pesagem, movimento de estoque, sync estável).

### E2.1 Agricultura
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R2-01 | Agrônomo | Como agrônomo, quero lançar o plantio com variedade, área e insumos, para saber o que entrou no talhão | Dado talhão com safra aberta, quando salvo plantio com 3 insumos, então aparece no extrato do talhão na hora e o estoque baixa após sincronizar; sem safra aberta, o app pede a safra em vez de bloquear | M | P1 | Sim. Evento imutável: reenvio deduplica; insumo excluído no servidor gera item rejeitado com aviso e a operação é mantida sem o insumo | R1-15, R1-16 |
| R2-02 | Agrônomo | Como agrônomo, quero registrar pulverização e adubação com dose, calda e receituário, para comprovar a aplicação e calcular o custo | Dado operação de trato, quando informo produto, dose/ha e área, então o sistema calcula quantidade total, valida dose acima da bula com aviso e guarda o receituário como anexo | M | P1 | Sim. Anexo sobe em fila separada; correção de dose é novo evento, nunca edição | R2-01 |
| R2-03 | Gerente | Como gerente, quero registrar a colheita com romaneio, umidade e impureza, para fechar a produção do talhão | Dado talhão colhido, quando lanço 3 cargas com peso úmido e umidade, então o sistema mostra sacas líquidas e a soma por talhão/safra, aceitando mais de uma carga no mesmo dia | M | P1 | Sim. `harvest` é imutável; duas cargas iguais no mesmo talhão só duplicam se o operador confirmar | R2-01 |
| R2-04 | Dono | Como dono, quero ver produtividade em sc/ha por talhão e safra, para comparar com a meta | Dado colheita encerrada, quando abro o talhão, então vejo sc/ha do talhão, da safra e a diferença para a meta; talhão sem colheita mostra "sem dados", não zero | M | P1 | Leitura. Número é derivado no servidor; nunca calculado no cliente | R2-03 |
| R2-05 | Gerente | Como gerente, quero abrir e encerrar a safra com planejado × realizado, para aprender com o ciclo | Dado safra com operações registradas, quando encerro, então o resumo congela área, produção, insumos e produtividade; safra encerrada não aceita novo plantio sem reabrir (auditado) | P | P2 | Leitura. Encerramento exige sinal; conflito de versão da safra mostra as duas versões | R2-01, R2-03 |
| R2-06 | Agrônomo | Como agrônomo, quero o extrato do talhão (operações, insumos, produção), para responder o histórico em uma tela | Dado talhão com 2 safras, quando abro o extrato, então vejo operações por data com custo de insumo, produção e observações, filtrável por safra | P | P2 | Sim (últimos 90 dias em espelho). Leitura agregada recalculada ao sincronizar | R2-02, R2-04 |

**Notas:** reaproveita `field_operation` + `operation_input` (R1); `harvest` nasce no R2 com `field_id`, `season_id`, peso úmido, umidade, impureza. `area_ha <= field.area_ha` é alerta, não bloqueio. Nada de "mapa de produtividade" (não objetivo).

### E2.2 Pecuária — sanidade e carência
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R2-07 | Vaqueiro | Como vaqueiro, quero registrar vermífugo ou vacina em 2 toques, para não esquecer a carência | Dado animal ou lote selecionado, quando escolho o produto da lista, então o app grava dose, data e carência do produto e mostra "liberado para venda em DD/MM"; produto sem carência cadastrada pede confirmação | M | P1 | Sim. `health_event`/`treatment` imutáveis: reenvio deduplica; animal transferido de lote no meio do sync mantém o evento no animal | R1-13 |
| R2-08 | Gerente | Como gerente, quero que animal ou lote em carência apareça bloqueado para venda, para não tomar multa do frigorífico | Dado tratamento com carência de 30 dias, quando abro o lote, então os animais aparecem com selo "em carência até…" e a lista de venda os destaca; o bloqueio é informativo, com liberação manual justificada | P | P1 | Sim (selo calculado a partir do evento local). Liberação manual exige sinal e é auditada | R2-07 |
| R2-09 | Vaqueiro | Como vaqueiro, quero vacinar o lote inteiro com contagem de cabeças e frascos, para fechar a campanha no curral | Dado lote de 120 cabeças, quando informo vacina e quantidade aplicada, então o sistema grava evento por lote, mostra divergência se a contagem diferir do rebanho e registra quem aplicou | M | P1 | Sim. Evento por lote, não por animal; se o lote mudou de composição no servidor, o evento fica com a composição do momento local e é sinalizado | R1-13, R1-14 |
| R2-10 | Gerente | Como gerente, quero registrar diagnóstico e tratamento de doença, para acompanhar o caso até a cura | Dado animal doente, quando registro diagnóstico, sintomas e protocolo, então o caso fica aberto com data de reavaliação e encerra com desfecho (curado, vendido, morto) | M | P2 | Sim. Caso é cadastro versionado: edição concorrente vira conflito por campo | R2-07 |
| R2-11 | Gerente | Como gerente, quero o histórico sanitário por brinco, para responder ao comprador e ao veterinário | Dado brinco digitado, quando abro o histórico, então vejo todos os eventos com data, produto, dose, carência e responsável, em ordem cronológica | P | P2 | Sim. Histórico é leitura de eventos já baixados | R2-07, R2-09 |

**Notas:** `health_event` (vacina, diagnóstico) + `treatment` (produto, dose, carência). Carência é **parâmetro do produto** por aplicação, não constante (ver `02-dominio.md` §9.2 — decisão ainda aberta, assume-se por evento com agregação no lote). Vocabulário na UI: "remédio", "carência", "liberado para venda".

### E2.3 Pecuária — reprodução
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R2-12 | Gerente | Como gerente, quero montar o protocolo de IATF do lote com as datas do manejo, para a equipe não perder dia | Dado lote de vacas, quando crio protocolo com D0, D8, D10 e inseminação, então o app gera as tarefas do protocolo por data e permite lançar cio observado fora do protocolo | M | P1 | Sim. `reproduction_event` imutável por evento; protocolo é cadastro versionado com conflito explícito | R1-13 |
| R2-13 | Gerente | Como gerente, quero registrar diagnóstico de gestação por animal, para saber a taxa de prenhez do lote | Dado lote inseminado há 35 dias, quando lanço o DG (prenhe, vazia, duvidoso), então o lote mostra taxa de prenhez e as vazias entram na lista de novo protocolo | M | P1 | Sim. `pregnancy_check` imutável; resultado corrigido é novo exame com `corrects_id` | R2-12 |
| R2-14 | Vaqueiro | Como vaqueiro, quero registrar o parto e a cria, para o bezerro já nascer no rebanho certo | Dado vaca prenhe, quando registro parto com data e sexo da cria, então o bezerro é criado com brinco provisório, vínculo com a mãe e lote do pasto; parto com problema aceita observação | M | P1 | Sim. Parto é evento imutável; cria é cadastro: brinco provisório duplicado gera conflito de unicidade para o gerente resolver | R1-13, R2-13 |
| R2-15 | Vaqueiro | Como vaqueiro, quero registrar morte ou venda com data e causa, para o rebanho não ficar inflado | Dado animal ativo, quando registro saída, então o status vira `dead`/`sold`, a data é obrigatória e o animal sai das contagens e da lotação; venda pede peso e valor opcional | P | P1 | Sim. Saída é evento; duas saídas para o mesmo animal no mesmo dia: a segunda é rejeitada com aviso | R1-13 |
| R2-16 | Dono | Como dono, quero ver prenhez, natalidade e intervalo entre partos, para comparar safra reprodutiva | Dado 2 estações de monta, quando abro os indicadores, então vejo taxa de prenhez, natalidade e intervalo médio por lote e por ano, com a quantidade de animais considerados | M | P2 | Leitura. Derivado no servidor; animal sem dado não entra no denominador | R2-13, R2-14 |

**Notas:** `reproduction_event` (cio, inseminação, protocolo), `pregnancy_check`, parto como evento com cria em `animal`. Nada de sêmen/genética, nada de ultrassom com imagem — só resultado.

### E2.4 Pecuária — manejo e pasto
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R2-17 | Gerente | Como gerente, quero planejar a rotação de pastos com entrada, saída e descanso, para não esgotar o capim | Dado 6 pastos, quando monto o rodízio, então vejo ocupação atual, dias de descanso e próximo pasto sugerido; pasto em descanso insuficiente aparece em vermelho, sem bloquear o lançamento | M | P1 | Sim. Rodízio é cadastro versionado; ocupação deriva de `lot_membership` | R1-12, R1-14 |
| R2-18 | Gerente | Como gerente, quero ver lotação em UA/ha por pasto, para ajustar carga antes de perder peso | Dado pasto com lote e pesagens, quando abro o pasto, então vejo UA total, UA/ha e capacidade informada; acima da capacidade, alerta com o excedente em UA | M | P2 | Sim (usa último peso conhecido). Recalculado ao sincronizar | R2-17, R1-17 |
| R2-19 | Gerente | Como gerente, quero mover o lote de pasto com data e motivo, para saber quanto tempo ficou em cada área | Dado lote no pasto A, quando movo para B, então encerra a ocupação de A e abre a de B na mesma transação, mantendo o histórico | P | P1 | Sim. Movimento de lote é evento; movimento repetido no mesmo dia deduplica | R1-14 |
| R2-20 | Dono | Como dono, quero GMD por lote e curva de peso, para decidir a hora de vender | Dado lote com 3 pesagens, quando abro o lote, então vejo GMD do período, peso médio e curva; lote com uma pesagem só mostra "precisa de nova pesagem" | P | P2 | Sim. GMD sempre derivado de `weighing` (nunca armazenado) | R1-17 |

**Notas:** rotação usa `pasture` + `lot_membership`; ocupação é derivada, não campo. Capacidade em UA é opcional (R1-12). Evitar "taxa de lotação por espécie forrageira" no R2.

### E2.5 Estoque
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R2-21 | Gerente | Como gerente, quero dar entrada de compra com custo, fornecedor e nota, para o custo médio refletir a realidade | Dado item existente, quando lanço entrada de 1.000 kg a R$ X, então o saldo sobe, o custo médio é recalculado e a entrada mostra fornecedor e número da nota | M | P1 | Sim. Movimento imutável; reenvio deduplica. Custo médio é sempre do servidor | R1-19 |
| R2-22 | Gerente | Como gerente, quero contar o estoque físico e ajustar a diferença, para acabar com estoque fantasma | Dado contagem de 20 itens no barracão, quando informo a quantidade contada, então o sistema mostra a diferença e gera um movimento de ajuste por item, com quem contou e quando | M | P1 | Sim. Ajuste é movimento `adjust`; contagem feita offline não conflita, vira ajuste datado | R2-21 |
| R2-23 | Financeiro | Como financeiro, quero ver custo médio e custo da última entrada por item, para conferir a saída | Dado item com 3 entradas, quando abro o item, então vejo custo médio vigente, custo da última entrada e o custo gravado em cada saída | M | P1 | Leitura. `unit_cost_cents` congelado na saída (invariante de domínio) | R2-21 |
| R2-24 | Gerente | Como gerente, quero validade e lote do produto no estoque, para não aplicar remédio vencido | Dado medicamento com validade, quando recebo a entrada, então o item guarda lote e validade e a lista destaca o que vence em 30 dias | P | P1 | Sim. Validade é atributo do movimento de entrada; item com dois lotes mostra os dois | R2-21 |
| R2-25 | Gerente | Como gerente, quero estoque mínimo por item com lista de reposição, para não parar a operação | Dado item com mínimo 500 kg, quando o saldo cai abaixo, então ele entra na lista "comprar" com saldo, mínimo e consumo médio dos últimos 90 dias | P | P1 | Sim (cálculo local com dados baixados). Lista recalculada no sync | R2-23 |
| R2-26 | Gerente | Como gerente, quero conciliar saldo negativo com a compra que chegou depois, para limpar a pendência sem perder rastro | Dado item com saldo -200 kg, quando chega a entrada, então o sistema sinaliza a pendência resolvida e mantém os dois movimentos ligados pelo histórico | P | P2 | Sim. Saldo negativo nunca é bloqueado (invariante); a conciliação é só visual | R2-22 |
| R2-27 | Gerente | Como gerente, quero cadastrar fornecedor e ver a última compra, para repetir o pedido certo | Dado fornecedor com 2 compras, quando abro o cadastro, então vejo itens comprados, último preço e data; fornecedor duplicado por nome parecido gera aviso | P | P2 | Sim. Cadastro versionado: edição concorrente → conflito | R2-21 |

**Notas:** entidades `supplier`, `purchase` no R2; `purchase` é cabeçalho da entrada, não nota fiscal fiscal. Custo médio é cálculo do servidor sobre `stock_movement`; transferência continua gerando 2 movimentos (R1-20). Não criar "saldo" como coluna.

### E2.6 Importação de planilhas (onboarding)
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R2-28 | Gerente | Como gerente, quero importar talhões e pastos da minha planilha, para não digitar 80 áreas | Dado arquivo com nome, área e cultura, quando envio, então vejo a prévia linha a linha, corrijo erros e confirmo; talhão repetido é atualizado, não duplicado | M | P1 | Não (escritório). Lote idempotente por `client_mutation_id`: reenviar o mesmo arquivo não duplica | R0-17 |
| R2-29 | Gerente | Como gerente, quero importar animais, lotes e brincos, para começar com o rebanho real | Dado planilha de 500 animais, quando importo, então cada linha vira animal com brinco, categoria, sexo e lote; brinco duplicado na planilha é bloqueado antes de gravar | G | P1 | Não. Importação é transação única por lote; erro grave desfaz tudo e mostra a linha | R1-13 |
| R2-30 | Gerente | Como gerente, quero importar itens com saldo e custo inicial, para o estoque começar certo | Dado planilha de 300 itens, quando importo, então cada item recebe uma entrada de abertura com custo informado e o saldo bate com a planilha | M | P2 | Não. Movimento de abertura é imutável e datado; reimportação gera aviso "já importado" | R2-21 |
| R2-31 | Gerente | Como gerente, quero desfazer uma importação errada em um clique, para não sujar o cadastro | Dado lote importado há menos de 24 h sem uso, quando desfaço, então os registros criados por ele somem (soft delete) e os atualizados voltam ao valor anterior; se algum já tem operação, o desfazer é bloqueado com a lista | P | P2 | Não. Desfazer é auditado e não apaga eventos | R2-28, R2-29 |

**Notas:** **[habilitador]** R2-31 existe porque importação errada é o risco número 1 de onboarding. Modelo de planilha por entidade, download do exemplo, mapeamento de coluna e validação por linha. Sem upload de Excel com fórmula ou macro — CSV/XLSX de valores.

## R3 — Financeiro e custo

**Objetivo:** o produtor confia no custo/ha e no custo/@. **Saída:** fecha o mês com o contador sem retrabalho e explica qualquer número em 2 cliques.
**Depende de:** R2 (estoque com custo médio, lote, safra, colheita).

### E3.1 Contas a pagar e receber
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R3-01 | Financeiro | Como financeiro, quero lançar conta a pagar com vencimento, categoria e centro de custo, para não perder boleto | Dado fornecedor e valor, quando salvo, então o título entra em "a vencer" com categoria e centro de custo obrigatórios; sem centro de custo, o sistema sugere e permite "ratear depois" | M | P1 | Leitura (consulta títulos baixados). Escrita exige sinal; conflito de edição mostra as duas versões | R2-21 |
| R3-02 | Financeiro | Como financeiro, quero lançar conta a receber de venda de grão, gado ou serviço, para acompanhar o que entra | Dado venda de 1.000 sc, quando lanço com cliente, quantidade e preço, então o título é criado com vencimento e vínculo opcional à safra ou lote | M | P1 | Leitura. Mesma regra de conflito de R3-01 | R2-03, R2-15 |
| R3-03 | Financeiro | Como financeiro, quero dar baixa total ou parcial com juros e multa, para o saldo do título ficar correto | Dado título vencido, quando registro pagamento parcial, então o saldo devedor diminui, juros/multa entram em categoria própria e o título continua aberto | M | P1 | Não. Baixa gera `transaction`; baixa repetida com mesmo `client_mutation_id` deduplica, com outro id é bloqueada por saldo | R3-01, R3-02 |
| R3-04 | Financeiro | Como financeiro, quero parcelar e repetir lançamentos, para não digitar 12 vezes o mesmo arrendamento | Dado valor total e 12 parcelas, quando confirmo, então o sistema cria 12 títulos com vencimentos mensais e um vínculo de origem comum | M | P2 | Não. Série é criada em transação única; edição de uma parcela não altera as demais | R3-01 |
| R3-05 | Dono | Como dono, quero aprovar pagamentos acima de um limite, para controlar o caixa | Dado limite configurado, quando o financeiro lança acima dele, então o título fica "aguardando aprovação" e o dono aprova ou recusa com motivo | P | P2 | Não. Aprovação é auditada; aprovação concorrente perde por `row_version` | R0-12, R3-01 |

**Notas:** `account` (título), `transaction` (movimento financeiro). Cliente/contraparte de receita não é entidade do domínio hoje — ver dúvidas. Vocabulário: "conta a pagar", "vencimento", "baixa".

### E3.2 Categorias, centros de custo e rateio
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R3-06 | Financeiro | Como financeiro, quero um plano de categorias pronto e editável, para classificar sem inventar nome | Dado organização nova, quando abro categorias, então vejo plano padrão rural (insumo, combustível, mão de obra, manutenção, arrendamento, venda de grão, venda de gado) e posso criar subcategoria | P | P1 | Leitura. Cadastro versionado com conflito explícito | R3-01 |
| R3-07 | Financeiro | Como financeiro, quero apontar cada lançamento a talhão, lote, pasto ou atividade, para saber onde o dinheiro foi | Dado despesa de adubo, quando escolho talhão e safra, então o custo entra no centro de custo e aparece no custo/ha daquele talhão | M | P1 | Leitura. `cost_center` é cadastro; vínculo com lançamento é campo versionado | R1-11, R1-12, R3-01 |
| R3-08 | Financeiro | Como financeiro, quero ratear custo compartilhado por área, UA, receita ou manual, para não jogar tudo na mesma atividade | Dado custo de máquina de R$ X, quando rateio 60% agricultura e 40% pecuária, então cada centro recebe sua parte e a soma fecha 100% (senão bloqueia com a diferença) | G | P1 | Não. Rateio é cálculo do servidor (`cost_allocation`); edição concorrente do mesmo lançamento vira conflito | R3-07 |
| R3-09 | Dono | Como dono, quero orçamento por safra e centro de custo, para comparar gasto com plano | Dado orçamento de insumos, quando o mês fecha, então vejo realizado × orçado e o desvio por categoria | M | P3 | Não. `budget` é cadastro; sem valor real, mostra "sem lançamento" | R3-07 |

**Notas:** rateio é o coração do "misto"; regra padrão = por área, com UA e receita como alternativas. Nunca permitir soma de rateio ≠ 100% (ou ≠ valor do lançamento). R3-09 fica para depois.

### E3.3 Caixa e conciliação
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R3-10 | Financeiro | Como financeiro, quero importar o extrato OFX do banco, para conciliar sem digitar | Dado arquivo OFX de 200 lançamentos, quando importo, então vejo cada linha, o sistema sugere match com títulos por valor e data e não importa o mesmo `FITID` duas vezes | G | P1 | Não. Dedup por `FITID` por conta; reenvio do arquivo responde "já importado" | R3-01, R3-03 |
| R3-11 | Dono | Como dono, quero fluxo de caixa realizado por semana e mês, para saber se sobra dinheiro | Dado 3 meses de lançamentos, quando abro o fluxo, então vejo entradas, saídas e saldo por semana/mês e por conta bancária, com o total do período | M | P1 | Leitura (cache do último sync). Número derivado de `transaction` | R3-03 |
| R3-12 | Dono | Como dono, quero fluxo projetado com os vencimentos, para planejar a compra de insumo | Dado títulos em aberto, quando abro a projeção de 90 dias, então vejo saldo projetado por semana e os 5 maiores compromissos, marcando o que é estimativa | M | P2 | Leitura | R3-03 |
| R3-13 | Financeiro | Como financeiro, quero regras de conciliação e uma fila de pendências, para fechar o extrato rápido | Dado 200 linhas importadas, quando 180 casam automaticamente, então as 20 restantes ficam em "conferir", com opção de criar lançamento novo ou vincular a título | P | P2 | Não. Conciliação é ato do servidor, auditado | R3-10 |

**Notas:** OFX 1.x/2.x de conta corrente; cartão fica para depois. Conciliação nunca altera valor do título: só vincula.

### E3.4 Custo e margem
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R3-14 | Dono | Como dono, quero custo por hectare do talhão na safra, para comparar com o arrendamento vizinho | Dado safra fechada com custos rateados, quando abro o talhão, então vejo custo total, custo/ha e composição por categoria; área zero ou sem custo mostra "incompleto", não R$ 0 | M | P1 | Leitura. `cost_allocation` + insumo + operação somados no servidor | R2-23, R3-08 |
| R3-15 | Dono | Como dono, quero custo por arroba do lote, para saber se a engorda paga | Dado lote fechado com pesagens e custos, quando abro o lote, então vejo custo total, arrobas produzidas (peso vivo ÷ rendimento parametrizado) e custo/@ | M | P1 | Leitura. Rendimento de carcaça é parâmetro por categoria, nunca constante | R2-20, R3-08 |
| R3-16 | Dono | Como dono, quero margem por safra, para decidir o que plantar no ano que vem | Dado receita de venda e custo da safra, quando abro a safra, então vejo receita, custo, margem em R$ e %, e o que ainda está em estoque sem venda | M | P1 | Leitura. Receita sem venda registrada aparece como "a comercializar" | R3-14, R3-02 |
| R3-17 | Dono | Como dono, quero margem por lote e por atividade, para comparar cria, recria e engorda | Dado 3 lotes fechados, quando comparo, então vejo margem por lote, por cabeça e por @, com o período de cada um | M | P2 | Leitura | R3-15 |
| R3-18 | Dono | Como dono, quero abrir a origem de qualquer número de custo, para confiar no sistema | Dado custo/ha de R$ Y, quando clico, então vejo a lista de lançamentos e movimentos que compõem o valor, com data, documento e quem lançou, e posso exportar | M | P1 | Leitura. Drill-down é read model; nunca recalcula diferente da tela pai | R3-14, R3-15 |
| R3-19 | Financeiro | Como financeiro, quero ajustar um custo com justificativa, para corrigir erro sem mexer no histórico | Dado lançamento classificado errado, quando reclassifico com motivo, então o custo migra de centro, os dois estados ficam no histórico e a alteração é auditada | P | P1 | Não. Ajuste é lançamento de correção, não edição destrutiva | R3-07 |

**Notas:** custo/@ usa peso vivo e rendimento da categoria; "arroba de carcaça" é o número que o frigorífico paga. Toda tela de custo tem botão "de onde vem". Custo incompleto é explícito — nunca R$ 0 silencioso.

### E3.5 Papéis e fechamento
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R3-20 | Owner | Como owner, quero dar escrita financeira ao papel `finance` sem liberar o resto, para separar responsabilidade | Dado membro com papel `finance`, quando ele entra, então lança e baixa títulos mas não altera cadastro de fazenda, talhão ou rebanho; RLS bloqueia o resto | P | P1 | Leitura. Permissão vem no pull; revogada no meio → itens retidos, com aviso | R0-12, R0-27 |
| R3-21 | Contador | Como contador externo, quero acesso somente leitura com exportação, para lançar na contabilidade sem pedir print | Dado papel `readonly`, quando exporta o mês, então recebe CSV/XLSX com data, documento, contraparte, valor, categoria e centro de custo; nada é editável | P | P1 | Leitura. Exportação é auditada (`data.exported`) | R3-06 |
| R3-22 | Financeiro | Como financeiro, quero fechar o mês e travar alterações, para o número não mudar depois de enviado | Dado mês fechado, quando alguém tenta lançar com data retroativa, então o sistema pede reabertura; reabrir exige owner e fica auditado | M | P2 | Não. Fechamento é ato de servidor; edição concorrente perde por versão | R3-11 |

**Notas:** papéis já existem em `02-dominio.md` §3; R3 só ajusta o que `finance` e `readonly` podem ver. Fechamento não é contabilidade fiscal (não objetivo).

## R4 — Gestão

**Objetivo:** o dono abre o app por decisão, não por curiosidade. **Saída:** uso semanal do dono e do gerente com pelo menos 1 decisão tomada a partir de alerta/relatório.
**Depende de:** R3 (custo e margem confiáveis).

### E4.1 Dashboards
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R4-01 | Dono | Como dono, quero um painel único com margem, caixa, rebanho e safra, para saber a situação em 30 segundos | Dado 1 fazenda, quando abro o painel, então vejo 4 cartões (margem da safra, saldo de caixa, cabeças e UA, sc/ha) com período explícito e link para o detalhe | M | P1 | Leitura (último dado baixado, com hora). Nada é calculado no cliente | R3-14, R3-16 |
| R4-02 | Gerente | Como gerente, quero o painel por atividade, para ver o que está fora da curva esta semana | Dado agricultura e pecuária, quando abro o painel, então vejo por atividade: custo acumulado, produção, pendências e alertas abertos | M | P2 | Leitura | R4-01 |
| R4-03 | Dono | Como dono, quero comparar safras e lotes lado a lado, para decidir o próximo ciclo | Dado 2 safras fechadas, quando comparo, então vejo custo/ha, sc/ha, margem e o delta em % entre elas, com o mesmo critério de cálculo | M | P2 | Leitura | R3-16, R3-17 |
| R4-04 | Gerente | Como gerente, quero uma lista "o que precisa de decisão", para começar o dia pelo que importa | Dado conflitos, carências, estoque mínimo e contas vencidas, quando abro a lista, então cada item tem ação direta e some ao ser resolvido | P | P1 | Leitura com ação que exige sinal | R1-09, R4-12, R4-13 |

**Notas:** dashboards são read models; nenhuma regra de negócio nova. Cache com carimbo de hora visível ("dados de hoje 06:12").

### E4.2 Relatórios e exportação
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R4-05 | Gerente | Como gerente, quero relatório de rebanho e movimentação, para conferir o mês | Dado período, quando gero, então vejo saldo inicial, entradas, saídas, mortes e saldo final por categoria e lote, e a soma fecha | P | P1 | Leitura | R2-15 |
| R4-06 | Dono | Como dono, quero relatório de custo e margem por centro, para levar à reunião | Dado safra, quando gero, então vejo custo por categoria e centro, receita e margem, com o mesmo número do painel | P | P1 | Leitura | R3-18 |
| R4-07 | Financeiro | Como financeiro, quero exportar qualquer relatório em PDF e Excel, para mandar por e-mail | Dado relatório aberto, quando exporto, então o PDF tem cabeçalho com fazenda, período e data de geração e o Excel mantém valores numéricos (centavos convertidos) | M | P1 | Não. Exportação auditada | R4-05, R4-06 |
| R4-08 | Dono | Como dono, quero receber relatório agendado por e-mail ou WhatsApp, para não precisar lembrar | Dado agendamento semanal, quando chega o dia, então o relatório é enviado com link e o agendamento mostra último envio e falhas | M | P3 | Não. Envio é servidor; sem fila local | R4-07 |
| R4-09 | Contador | Como contador, quero um pacote mensal fechado, para importar no meu sistema | Dado mês fechado, quando baixo o pacote, então recebo lançamentos, centros e categorias em arquivo único com layout documentado | P | P2 | Não | R3-21, R3-22 |
| R4-10 | Gerente | Como gerente, quero rastreabilidade do lote para venda, para responder ao comprador | Dado lote a vender, quando gero o documento, então vejo entradas, sanidade, carência cumprida, pesagens e GMD, com data de cada evento | P | P1 | Leitura | R2-11, R2-20 |

**Notas:** R4-08 fica para depois; começar com "enviar agora". WhatsApp depende do canal do R5 — não prometer no R4.

### E4.3 Alertas
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R4-11 | Gerente | Como gerente, quero alerta de vacinação e protocolo atrasado, para não perder a janela | Dado protocolo com dose em D10, quando a data chega e não há evento, então o alerta abre com lote, dose e dias de atraso e fecha quando o evento é lançado | M | P1 | Sim (alerta calculado no app sobre dados baixados). Sem duplicar ao sincronizar | R2-12 |
| R4-12 | Gerente | Como gerente, quero alerta de carência ativa e de liberação, para vender na data certa | Dado animal em carência, quando faltam 7 dias para liberar, então o alerta lista animal, brinco, produto e data; ao vencer, muda para "liberado" | P | P1 | Sim. Estado derivado do evento; relógio errado do device não antecipa liberação | R2-07, R2-08 |
| R4-13 | Gerente | Como gerente, quero alerta de estoque mínimo e validade, para comprar e aplicar a tempo | Dado item abaixo do mínimo ou vencendo em 30 dias, quando abro os alertas, então vejo a lista ordenada por urgência com saldo, mínimo e dias restantes | P | P1 | Sim. Recalculado localmente no sync | R2-24, R2-25 |
| R4-14 | Gerente | Como gerente, quero alerta de manutenção preventiva, para não quebrar máquina na safra | Dado plano de 250 h e horímetro em 248 h, quando abro os alertas, então vejo máquina, serviço e horas restantes; atrasado fica em vermelho | M | P2 | Sim. Horímetro é evento; alerta derivado do último lançamento | R4-18, R4-19 |
| R4-15 | Gerente | Como gerente, quero alerta de sincronização parada, para descobrir celular sem enviar dado | Dado device sem sync há 48 h com fila, quando abro os alertas, então vejo quem, quantos registros e desde quando; o próprio usuário também vê no app | P | P1 | Sim (avaliação local + servidor). Não gera conflito, só aviso | R1-23 |
| R4-16 | Gerente | Como gerente, quero atribuir alerta a uma pessoa e silenciar o que não uso, para não virar ruído | Dado alerta aberto, quando atribuo ao vaqueiro, então ele aparece na lista dele; silenciar exige motivo e data de retorno | P | P2 | Sim. Atribuição é cadastro versionado; conflito mostra as duas versões | R4-11 |

**Notas:** alertas nascem de regra simples sobre dado existente — sem motor de eventos externo. Todo alerta tem: o que, onde, desde quando, ação. Push no R4 é opcional (iOS limita PWA); a central dentro do app é a fonte de verdade.

### E4.4 Frota
| ID | Persona | História | Aceite (Dado/Quando/Então) | Esf. | Pri. | Offline / conflito | Depende |
|---|---|---|---|---|---|---|---|
| R4-17 | Gerente | Como gerente, quero cadastrar máquina, implemento e conjunto, para saber o que existe na fazenda | Dado trator e pulverizador, quando cadastro, então cada um tem tipo, ano, horímetro inicial e vínculo de conjunto; máquina sem horímetro é permitida | P | P1 | Sim. Cadastro versionado com conflito explícito | R0-17 |
| R4-18 | Tratorista | Como tratorista, quero lançar horímetro e km em 2 toques, para alimentar manutenção e custo | Dado máquina selecionada, quando informo a leitura, então o app registra data e operador e recusa leitura menor que a anterior sem confirmação | M | P1 | Sim. `meter_reading` imutável; leitura repetida deduplica; leitura menor vira pendência para o gerente | R4-17 |
| R4-19 | Gerente | Como gerente, quero plano de manutenção por intervalo, para preventiva acontecer antes da quebra | Dado plano a cada 250 h, quando o horímetro passa do marco, então o sistema abre pendência de manutenção com o serviço previsto e horas excedidas | M | P2 | Sim. `maintenance_plan` cadastro; alerta derivado | R4-18 |
| R4-20 | Gerente | Como gerente, quero ordem de serviço com peças e mão de obra, para saber quanto custou o reparo | Dado manutenção, quando abro OS e lanço 3 peças e 4 h de mão de obra, então o custo entra no centro de custo da máquina e a OS fecha com data e responsável | M | P2 | Sim. OS é cadastro versionado; peças podem baixar estoque ao sincronizar | R4-19, R2-21 |
| R4-21 | Tratorista | Como tratorista, quero registrar abastecimento com litros e horímetro, para medir consumo | Dado abastecimento, quando informo litros e horímetro, então o sistema calcula L/h e L/ha da operação e mostra consumo fora do padrão | M | P1 | Sim. `fuel_log` imutável; dois abastecimentos no mesmo horímetro geram aviso | R4-18 |
| R4-22 | Dono | Como dono, quero custo por hora e por hectare de cada máquina, para decidir terceirizar ou comprar | Dado 3 meses de OS, combustível e operações, quando abro a máquina, então vejo custo/h, custo/ha e horas trabalhadas, com a composição do custo | M | P2 | Leitura. Custo/h = manutenção + combustível + rateio ÷ horas | R4-20, R4-21 |

**Notas:** frota no R4 é **custo e disponibilidade**, não telemetria. Sem integração de CAN bus, sem apontamento automático de implemento. Operação agrícola (R1) e horímetro se ligam pelo `field_operation`, não por novo evento.

## Priorização e dependências

1. **R2 primeiro agricultura + estoque.** Sem custo médio e sem colheita, custo/ha não existe; são a base do R3.
2. **Sanidade/carência antes de reprodução.** Carência é risco financeiro e sanitário imediato; IATF é ganho de produtividade.
3. **R3 na ordem: títulos → centros de custo → rateio → custo/margem.** Custo antes de relatório; conciliação OFX pode entrar em paralelo.
4. **R4 depois de R3 fechado.** Dashboard sobre custo errado destrói confiança mais rápido do que a ausência do dashboard.
5. **Importação de planilha (R2-28/29) é onboarding, não conveniência.** Sem ela, o cliente não migra e o R2 não é usado.

### O que pode ficar para depois
- **R2:** R2-27 (fornecedor detalhado), R2-31 (desfazer importação), R2-05 (planejado × realizado), R2-16 (indicadores reprodutivos) — entregar taxa de prenhez simples.
- **R3:** R3-09 (orçamento), R3-12 (fluxo projetado), R3-04 (recorrência), R3-05 (aprovação por limite).
- **R4:** R4-08 (relatório agendado), R4-16 (atribuir/silenciar), R4-03 (comparativo histórico), R4-22 (custo/h detalhado).

## Riscos de escopo

| Risco | Sinal de que está acontecendo | Contenção |
|---|---|---|
| Pecuária reprodutiva virar software de veterinário (protocolos customizados, exame com imagem, sêmen) | Cada cliente pede um protocolo diferente e "só falta" um campo | Protocolo = sequência de datas e produtos; DG é resultado, não laudo. Imagem fica para R6+ |
| Financeiro e custo virarem contabilidade | Pedido de plano de contas, SPED, nota fiscal, DRE formal | R3 é gestão de caixa e custo gerencial. Contabilidade fiscal é explicitamente não objetivo |
| Importação de planilha "aceitar qualquer planilha" | Cada onboarding exige um formato novo e ajuste manual no código | Modelo fixo por entidade + mapeamento de coluna; formato fora do modelo é recusado com explicação |
| Alertas e relatórios virarem produto de BI | Pedido de filtro ad hoc, gráfico novo por cliente, agendamento complexo | 4 cartões fixos + 8 relatórios nomeados. BI self-service só com demanda paga comprovada |
| Frota puxar telemetria/manutenção corretiva especializada | Pedido de integração de máquina, catálogo de peças, estoque por oficina | Frota = horímetro + plano + OS + combustível. Sem integração de hardware no R4 |

## Métricas de sucesso por release

| Release | Métrica | Meta inicial |
|---|---|---|
| R2 | Fazendas com safra encerrada no sistema | ≥ 60% das fazendas ativas no ciclo |
| R2 | Lotes com custo fechado | ≥ 50% dos lotes encerrados |
| R2 | Importações concluídas sem suporte | ≥ 70% dos onboarding |
| R3 | Fazendas com custo/ha ou custo/@ preenchido | ≥ 70% após 90 dias |
| R3 | Meses fechados sem ajuste manual posterior | ≥ 80% |
| R3 | Contadores que recebem exportação | ≥ 50% das organizações |
| R4 | Dono com acesso semanal | ≥ 60% das organizações |
| R4 | Alertas resolvidos em 7 dias | ≥ 70% |
| R4 | Decisões registradas a partir de relatório (entrevista) | ≥ 3 por fazenda/trimestre |

## Dúvidas que exigem decisão do fundador

1. **Contraparte de receita:** criar entidade `customer` no R3 ou usar o `supplier` do R2 com flag? Impacta `02-dominio.md` e o schema.
2. **Carência:** bloquear venda no sistema ou apenas avisar? Hoje o desenho é informativo com liberação justificada — o produtor aceita?
3. **Rateio padrão do misto:** área, UA ou receita? O R3 assume área como padrão; precisa validar com 2 design partners.
4. **Rendimento de carcaça:** quem informa (produtor, frigorífico, tabela por categoria) e qual o padrão inicial?
5. **Arrendamento no custo/ha:** custo fixo por hectare entra no custo da safra ou fica fora (custo de estrutura)?
6. **R2 sem R3:** o cliente aceita ver custo de insumo e não custo total por 1 release? Se não, R2 e R3 precisam ser vendidos juntos.
7. **Frota no R4:** custo/hora entra no custo/ha automaticamente ou é relatório separado? Afeta o rateio (R3-08).
