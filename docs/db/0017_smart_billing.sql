-- ============================================================================
-- AgroGestor — Migration 0017 (R5: planos inteligentes e venda)
-- Preço anual, recursos, destaque e ordenação nos planos; ciclo de cobrança
-- por organização e por fatura.
-- ============================================================================

begin;

alter table plan
  add column tagline text,
  add column description text,
  add column features jsonb not null default '[]'::jsonb,
  add column annual_price_cents integer not null default 0
    check (annual_price_cents >= 0),
  add column recommended boolean not null default false,
  add column sort_order integer not null default 0;

alter table organization
  add column billing_cycle text not null default 'month'
    check (billing_cycle in ('month','year'));

alter table billing_invoice
  add column billing_cycle text not null default 'month'
    check (billing_cycle in ('month','year'));

update plan set
  tagline = 'Conheça sem compromisso',
  description = 'Teste a operação completa por 14 dias e veja o custo aparecer sozinho.',
  features = '["1 fazenda","Até 3 usuários","Lavoura e pecuária","Estoque e sanidade","Custo por hectare e arroba","Funciona offline","14 dias de avaliação"]'::jsonb,
  annual_price_cents = 0,
  recommended = false,
  sort_order = 1
where code = 'trial';

update plan set
  tagline = 'Para uma fazenda',
  description = 'A operação do dia a dia com custo por talhão e por arroba, sem planilha paralela.',
  features = '["1 fazenda","Até 5 usuários","Lavoura e pecuária","Estoque e sanidade","Financeiro e fluxo de caixa","Custo por hectare e arroba","Relatórios CSV e PDF","Funciona offline"]'::jsonb,
  annual_price_cents = 199000,
  recommended = true,
  sort_order = 2
where code = 'essencial';

update plan set
  tagline = 'Para quem cresce',
  description = 'Mais fazendas, financeiro completo, frota e margem por safra, lote e atividade.',
  features = '["Até 3 fazendas","Até 15 usuários","Tudo do Essencial","Financeiro completo e OFX","Frota e custo por hora","Margem por safra e lote","Relatórios agendados","Suporte prioritário"]'::jsonb,
  annual_price_cents = 499000,
  recommended = false,
  sort_order = 3
where code = 'profissional';

commit;
