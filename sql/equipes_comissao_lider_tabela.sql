-- Comissão do líder da equipe em TABELA À PARTE, que o pré-posto não consegue ler (nem pelo navegador, nem pela API).
--
-- Antes: a comissão do líder (Márcio) ficava dentro de vendas.sub_representantes (entrada com "lider": true), e o pré-posto
-- lê a própria venda, então conseguia ver o valor consultando a tabela direto. Agora ela fica em vendas_comissao_lider:
--   * escritório (qualquer login que não seja representante): lê e grava tudo;
--   * representante: só lê a linha em que ele mesmo é o líder; nunca grava. O pré-posto não enxerga linha nenhuma.
--
-- Rode CADA bloco sozinho, na ordem, ANTES do deploy do site. Sem este SQL o site continua gravando como antes (dentro da venda).

-- ============================== BLOCO 1: tabela e regras de acesso ==============================
create table if not exists vendas_comissao_lider (
  venda_id   text primary key references vendas(id) on delete cascade,
  lider_nome text not null,
  pct        numeric(6,2) not null default 0,
  valor      numeric(14,2) not null default 0,
  updated_at timestamptz not null default now()
);
alter table vendas_comissao_lider enable row level security;

drop policy if exists "comissao lider leitura" on vendas_comissao_lider;
create policy "comissao lider leitura" on vendas_comissao_lider for select
  using (current_user_role() <> 'representante'
         or lower(trim(both from lider_nome)) in (select meus_nomes_representante()));

drop policy if exists "comissao lider escritorio grava" on vendas_comissao_lider;
create policy "comissao lider escritorio grava" on vendas_comissao_lider for all
  using (current_user_role() <> 'representante')
  with check (current_user_role() <> 'representante');

-- ============================== BLOCO 2: conferência (rode sozinha) ==============================
-- Quantas vendas já têm a comissão do líder gravada DENTRO da venda (jeito antigo). Se der 0, o bloco 3 e o 4 não são necessários.
select count(*) as vendas_com_lider_dentro_da_venda
from vendas v, jsonb_array_elements(case when jsonb_typeof(v.sub_representantes) = 'array' then v.sub_representantes else '[]'::jsonb end) s
where s->>'lider' = 'true';

-- ============================== BLOCO 3: só se o bloco 2 deu mais que 0 — copia para a tabela ==============================
insert into vendas_comissao_lider (venda_id, lider_nome, pct, valor)
select v.id, s->>'nome', coalesce((s->>'pct')::numeric, 0), coalesce((s->>'valor')::numeric, 0)
from vendas v, jsonb_array_elements(case when jsonb_typeof(v.sub_representantes) = 'array' then v.sub_representantes else '[]'::jsonb end) s
where s->>'lider' = 'true'
on conflict (venda_id) do nothing;

-- ============================== BLOCO 4: só se o bloco 2 deu mais que 0 — tira de dentro da venda ==============================
-- ANTES: liste os gatilhos de vendas (select tgname from pg_trigger where tgrelid = 'vendas'::regclass and not tgisinternal;)
-- e me mostre. Um UPDATE em vendas pode disparar gatilhos (já aconteceu com entregas). Os gatilhos de usuário ficam desligados
-- só durante este comando.
alter table vendas disable trigger user;
update vendas v
set sub_representantes = nullif((
  select coalesce(jsonb_agg(s), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(v.sub_representantes) = 'array' then v.sub_representantes else '[]'::jsonb end) s
  where coalesce(s->>'lider', 'false') <> 'true'
), '[]'::jsonb)
where exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v.sub_representantes) = 'array' then v.sub_representantes else '[]'::jsonb end) s where s->>'lider' = 'true');
alter table vendas enable trigger user;
