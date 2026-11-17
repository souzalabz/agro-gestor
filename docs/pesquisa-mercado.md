# Pesquisa de mercado — software de gestão agro no Brasil

> Status: vivo · Público: fundador, produto e investidores · Consulta: 17/11/2026
> Objetivo: decidir posicionamento, preço e canal do AgroGestor (R5). Não é análise de investimento.
> Convenção: "preço não publicado" = a empresa não divulga valor; "não encontrado" = não localizei fonte pública confiável.

## 1. Panorama

O mercado é grande em número de fornecedores e pequeno em transparência. O Radar Agtech Brasil 2024 mapeou **1.972 agtechs** no país, com forte concentração em soluções "dentro da fazenda" (gestão rural, automação e monitoramento) — categoria que inclui os concorrentes diretos do AgroGestor ([Radar Agtech, 2024](https://radaragtech.com/pt/relatorio-radar-agtech-brasil-2024.html)).

Adoção de canal é alta; adoção de gestão é baixa. A 9ª pesquisa ABMRA ouviu **3,1 mil produtores em 16 estados e 15 culturas**: **96% usam o WhatsApp como principal ferramenta de consulta para decisão de negócio** (75% em 2021), 66% citam sites especializados e 61% o YouTube; a TV aberta caiu de 95% (2013) para 80% ([Globo Rural, 18/09/2025](https://globorural.globo.com/tecnologia-e-inovacao/noticia/2025/09/whatsapp-e-o-principal-meio-de-informacao-do-produtor-rural-revela-pesquisa.ghtml)). Em contraste, pesquisa Sebrae/Embrapa/Inpe de 2020 mostrava **22,2% usando aplicativo ou programa para gestão da propriedade** — dado antigo, mas o único oficial que encontrei com esse recorte ([Sebrae, 10/08/2020](https://agenciasebrae.com.br/inovacao-e-tecnologia/pesquisa-inedita-revela-comportamento-do-produtor-rural-841-acessam-tecnologias-digitais/)).

O canal cooperativo é infraestrutura de distribuição. O AnuárioCoop 2026 registra **1.254 cooperativas agropecuárias**, **1.132.303 cooperados** e **R$ 487,3 bilhões** em ingressos em 2025 ([Sistema OCB, 03/08/2026](https://www.somoscooperativismo.coop.br/noticias-representacao/cooperativas-agropecuarias-movimentam-r-487-3-bilhoes-e-ampliam-presenca-no-pais)). Para um SaaS vertical, isso é canal e não apenas mercado: a cooperativa já vende insumo, assistência técnica e armazenagem ao produtor.

Compliance virou gatilho de compra na pecuária. O **PNIB** (Portaria SDA/MAPA 1.331/2025) impõe quatro etapas: sistema federal em 2025, adequação dos estados até 31/12/2026, identificação de animais em manejo sanitário e protocolos privados entre 2027 e 2029, e **identificação individual de 100% dos bovinos e búfalos antes da primeira movimentação até 31/12/2032**; a partir de **01/01/2033 é vedada a movimentação de animal não identificado** ([DOU, 23/07/2025](https://www.in.gov.br/en/web/dou/-/portaria-sda/mapa-n-1.331-de-21-de-julho-de-2025-643581903)). Nenhum concorrente mapeado trata isso como módulo de conformidade de primeira classe.

**Sazonalidade:** não encontrei dado público de sazonalidade de compra de software. O que existe é o calendário agrícola (plantio e colheita) e o calendário de feiras; tratamos como hipótese a validar, não como fato de mercado.

## 2. Concorrentes

| Produto | Foco e público | Preço publicado (consulta 17/11/2026) | Pontos fortes | Lacuna vs. fazenda mista offline-first |
|---|---|---|---|---|
| **Aegro** | Grãos + financeiro/fiscal; produtor, contador e agrônomo | **Não publicado**; planos Lucratividade, Avançado, Premium e BPO, usuários ilimitados ([planos](https://aegro.com.br/produtos/)) | Marca forte, NF-e, Open Finance, `Aegrozap` no WhatsApp, app de campo offline, módulo Pecuária | Pecuária é **módulo adicional**, não núcleo misto; preço opaco; custo conjunto grão+gado não é a proposta central |
| **upCampo** | Agricultura (soja, algodão, pesquisa e sementes); fazendas médias e grandes | **R$ 15 mil/ano até 1.000 ha**; acima, **R$ 5/ha/ano por módulo**, mínimo R$ 15 mil/ano; usuários ilimitados e app offline incluso ([preços, 11/09/2026](https://www.upcampo.com.br/post/quanto-custa-um-software-de-gestao-agricola)) | Único com preço realmente público; importação por KML e implantação assistida por IA; foco em operação e custo por talhão | Não é pecuária; ticket mínimo alto para 200–500 ha; sem custo por arroba |
| **Campo Gestão** | Pequenas e médias fazendas mistas; gestão e consultoria | **R$ 400/mês** software; **R$ 150/mês** BI; **R$ 150/mês** central de serviços ([planos](https://campogestao.com/)) | Preço baixo e modular; proposta próxima de fazenda mista | Site com conteúdo placeholder e sinais de baixa manutenção; sem evidência de offline robusto ou sync auditável |
| **JetBov** | Pecuária de corte; pecuarista profissional e corporativo | **Sob consulta** em todos os planos ([planos](https://jetbov.com/planos-e-precos/)) | Offline no app, RFID e balança, custeio por animal, financeiro e API nos planos altos | Pecuária-only; pecuarista puro não sente dor de rateio com lavoura; preço opaco |
| **Ideagri / Rúmina** | Pecuária de leite; fazendas e grupos leiteiros | **Não publicado** ([site](https://www.ideagri.com.br/)) | Integração com ordenha, desktop offline com sync, `Rúmi` no WhatsApp, relatórios maduros | Leite, não corte; forte em zootecnia, fraco em agricultura e custo de grão |
| **GAtec (by Senior)** | Agroindústria, cooperativa e grandes grupos; cana, grãos, logística | **Não publicado**; proposta sob demanda ([site](https://gatec.com.br/)) | Robustez de ERP, 72 das 100 maiores empresas do agro como clientes (claim do fornecedor), logística e originação | Implantação pesada; não atende 200–3.000 ha; fora do ICP |
| **TOTVS Agro** | Grandes produtores, bioenergia, multicultivo, originação | **Não publicado** ([site](https://www.totvs.com/agro/)) | Apontamento offline, 1.100+ clientes no agro, integração fiscal e industrial | Custo e complexidade de ERP; ciclo de venda longo; não é self-service |
| **Agrotools** | B2B: crédito, seguro, ESG, supply chain | **Não publicado**; orçamento sob demanda ([site](https://agrotools.com.br/)) | Dados geoespaciais e compliance de cadeia; clientes bancos e indústrias | Não é gestão operacional da fazenda; não serve ao produtor como sistema do dia a dia |
| **Planilhas e caderno** | Qualquer porte; o concorrente real | Custo do tempo e do erro; sem preço de licença | Flexível, conhecido, funciona sem sinal e sem treinamento | Sem histórico confiável, sem saldo, sem GMD, sem custo por talhão/@; erro silencioso |

**Não verificados:** **Bovcontrol** (site inacessível nas tentativas de 17/11/2026), **Siagri** (site inacessível) e **"Sistema Campo"** (não localizei produto com esse nome; provável confusão com Campo Gestão). Registro como lacuna de pesquisa, não como ausência de mercado.

## 3. Preços praticados

| Modelo | Quem usa | Valor público encontrado | O que é opaco |
|---|---|---|---|
| Por hectare/ano | upCampo | R$ 5/ha/ano por módulo acima de 1.000 ha; mínimo R$ 15 mil/ano | Módulos completos, serviço de implantação presencial, IA cobrada à parte |
| Por fazenda/mês | Campo Gestão | R$ 400/mês (software), R$ 150/mês (BI), R$ 150/mês (serviço) | Limites de usuários, área, suporte e fidelidade |
| Por plano + módulos | Aegro | Não publicado | Tudo: valor, limites, módulo Pecuária, serviços |
| Sob consulta | JetBov, Ideagri, GAtec, TOTVS, Agrotools | Não publicado | Tudo; o preço só aparece na proposta |
| Gratuito/freemium | Apps de NF-e e alguns de campo | Não encontrado com escopo de gestão completa | Monetização por serviço ou módulo |

A faixa de **R$ 5 a R$ 30 por hectare ao ano** é afirmação de um fornecedor (upCampo) sobre o mercado, não medição independente — usar como referência de negociação, não como verdade estatística. O modelo dominante é **sob consulta**; a exceção pública é a de players menores, o que sugere que transparência de preço ainda é diferencial e não padrão.

Para o ICP de 200–3.000 ha, a hipótese de R$ 399–699/mês do `00-visao-produto.md` equivale a R$ 4.788–8.388/ano, abaixo do mínimo de R$ 15 mil/ano da upCampo. Isso é coerente com um produto mais simples, mas exige prova de valor em custo/ha e custo/@ para não ser comparado a "planilha grátis".

## 4. Canais de aquisição e implicações para o R5

| Canal | Evidência | Implicação para o R5 |
|---|---|---|
| WhatsApp | 96% dos produtores usam para decisão de negócio ([ABMRA/Globo Rural, 2025](https://globorural.globo.com/tecnologia-e-inovacao/noticia/2025/09/whatsapp-e-o-principal-meio-de-informacao-do-produtor-rural-revela-pesquisa.ghtml)) | Canal de suporte, convite e lembrete — não de aquisição paga. Atendimento em horário de campo e resposta < 2 h é parte do produto |
| Cooperativa | 1.254 coops agro e 1,13 milhão de cooperados ([OCB, 2026](https://www.somoscooperativismo.coop.br/noticias-representacao/cooperativas-agropecuarias-movimentam-r-487-3-bilhoes-e-ampliam-presenca-no-pais)) | Venda em lote para associados, com treinamento e importação assistida; exige contrato e faturamento por organização |
| Revenda e agrônomo | Prática de mercado; sem dado público de conversão | Parceiro influencia a compra, mas não quer ser operador do sistema; modelo de indicação, não de revenda com margem |
| Feiras | Prática de mercado; números de público não verificados nesta pesquisa | Bom para demo e lista, ruim para ciclo de venda; o R5 não deve depender de feira |
| Digital/self-service | Aegro tem trial e cadastro online; upCampo tem mês grátis | Trial de 14 dias com 1 fazenda é compatível; onboarding precisa ser autoexplicativo em 15 minutos |

Conclusão para o R5: **cobrança por organização/fazenda, não por assento**, continua correta. O canal cooperativo é o único com escala e confiança para compensar a ausência de marca; WhatsApp é retenção, não aquisição.

## 5. Barreiras de adoção e como os concorrentes respondem

A pesquisa Sebrae/Embrapa/Inpe (2020) lista as barreiras declaradas: **custo de máquinas, equipamentos ou aplicativos (67,1%)**, **problemas ou falta de conexão no campo (47,8%)**, **custo de serviços especializados (44%)** e **falta de conhecimento sobre qual tecnologia usar (40,9%)** ([fonte](https://agenciasebrae.com.br/inovacao-e-tecnologia/pesquisa-inedita-revela-comportamento-do-produtor-rural-841-acessam-tecnologias-digitais/)). São barreiras de preço, rede e confiança — não de funcionalidade.

Como o mercado responde:
- **Offline:** Aegro Campo, JetBov e TOTVS anunciam coleta offline; Ideagri mantém desktop offline com sync. Offline já é **requisito de entrada**, não diferencial.
- **Onboarding:** upCampo oferece importação por KML e implantação assistida por IA; Aegro tem trial e base de ajuda; Campo Gestão oferece teste de 15 dias. **Não encontrei** evidência pública de importação de planilha histórica em escala como proposta central de nenhum concorrente.
- **Preço:** só upCampo e Campo Gestão publicam. Todos os demais empurram a descoberta para a reunião.
- **Campo:** apps continuam com formulários longos e vocabulário de ERP; a exceção é o discurso "2 toques" de alguns apps de campo, sem prova pública de tempo de tarefa.

A barreira que ninguém resolveu bem é a **migração do histórico**. O produtor não troca de sistema para começar do zero: ele troca se levar talhões, animais, estoque e custos anteriores junto.

## 6. Oportunidades para o AgroGestor

1. **Compliance PNIB como módulo de valor, não de custo.** Prazo de 2033 e obrigação antes da primeira movimentação criam urgência legal na pecuária ([Portaria 1.331/2025](https://www.in.gov.br/en/web/dou/-/portaria-sda/mapa-n-1.331-de-21-de-julho-de-2025-643581903)). Nenhum concorrente mapeado empacota isso como "conformidade + custo por arroba".
2. **Custo misto grão+gado no mesmo centro de custo.** Aegro tem pecuária como módulo adicional; JetBov é pecuária-only; upCampo é agricultura. O rateio de pasto reformado, máquina e mão de obra entre atividades continua sem dono claro.
3. **Onboarding por planilha + IA de importação.** É a barreira declarada de confiança e a lacuna de evidência pública dos concorrentes; casa com o diferencial nº 3 da visão de produto.
4. **Preço transparente para o "meio da tabela".** upCampo começa em R$ 15 mil/ano; Campo Gestão é barato, mas de baixa sofisticação. Há espaço entre R$ 5 mil e R$ 15 mil/ano para fazenda mista de 200–3.000 ha.
5. **Canal cooperativo com treinamento no curral.** 1,13 milhão de cooperados e cooperativas que já vendem assistência técnica tornam o onboarding assistido viável a custo marginal baixo.
6. **WhatsApp como retenção, não como captação.** Com 96% de uso, lembrete de carência, convite de equipe e cobrança de pendência pelo WhatsApp reduzem churn sem exigir app nativo.

## 7. Fontes (acesso em 17/11/2026)

- Radar Agtech Brasil 2024 — https://radaragtech.com/pt/relatorio-radar-agtech-brasil-2024.html
- Globo Rural/ABMRA, 18/09/2025 — https://globorural.globo.com/tecnologia-e-inovacao/noticia/2025/09/whatsapp-e-o-principal-meio-de-informacao-do-produtor-rural-revela-pesquisa.ghtml
- Sebrae/Embrapa/Inpe, 10/08/2020 — https://agenciasebrae.com.br/inovacao-e-tecnologia/pesquisa-inedita-revela-comportamento-do-produtor-rural-841-acessam-tecnologias-digitais/
- Sistema OCB/AnuárioCoop 2026, 03/08/2026 — https://www.somoscooperativismo.coop.br/noticias-representacao/cooperativas-agropecuarias-movimentam-r-487-3-bilhoes-e-ampliam-presenca-no-pais
- PNIB, Portaria SDA/MAPA 1.331/2025 — https://www.in.gov.br/en/web/dou/-/portaria-sda/mapa-n-1.331-de-21-de-julho-de-2025-643581903
- Aegro, planos — https://aegro.com.br/produtos/
- upCampo, preços, 11/09/2026 — https://www.upcampo.com.br/post/quanto-custa-um-software-de-gestao-agricola
- Campo Gestão, planos — https://campogestao.com/
- JetBov, planos — https://jetbov.com/planos-e-precos/
- Ideagri/Rúmina — https://www.ideagri.com.br/
- GAtec (by Senior) — https://gatec.com.br/
- TOTVS Agro — https://www.totvs.com/agro/
- Agrotools — https://agrotools.com.br/
- MAPA, GTA — https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/cgtqa/t_nacional/gta

**Não encontrado:** preço publicado de Aegro, Ideagri, JetBov, GAtec, TOTVS e Agrotools; números de adoção de software de gestão posteriores a 2020; dados de sazonalidade de compra; site acessível de Bovcontrol e Siagri; produto chamado "Sistema Campo".
