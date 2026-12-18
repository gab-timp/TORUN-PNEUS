-- Comissão fixa por equipe (pré-posto e líder) e a leitura dela para o lançamento de vendas.
--
-- Cada equipe (um representante principal, o "líder", com os pré-postos dele) tem três percentuais:
--   pct_pre_posto      comissão do pré-posto na venda dele                        (padrão 2,50)
--   pct_lider          comissão do líder sobre cada venda de pré-posto            (padrão 1,50)
--   pct_lider_proprio  comissão do líder em venda dele mesmo, sem pré-posto       (padrão 4,00)
-- Equipe sem linha nesta tabela usa os padrões acima.
-- A venda já lançada NÃO muda quando o percentual muda: a comissão do líder fica gravada na própria venda
-- (vendas.sub_representantes, entrada com "lider": true), e a do pré-posto em vendas.comissao_percentual.
--
-- RODE CADA BLOCO SOZINHO, NA ORDEM (o Supabase só mostra o resultado da última consulta), ANTES do deploy do site.
-- Pré-requisito: sql/equipes_representantes.sql. Nenhum bloco mexe em dado existente.
-- Para desfazer: drop function equipes_para_venda(); drop table equipes_comissao;
-- (sem eles o site volta a funcionar como antes: o lançamento não preenche nada sozinho).

-- ============================== BLOCO 1: tabela ==============================
create table if not exists equipes_comissao (
  chefe_user_id      uuid primary key references user_roles(user_id) on delete cascade,
  pct_pre_posto      numeric(6,2) not null default 2.5 check (pct_pre_posto >= 0 and pct_pre_posto <= 100),
  pct_lider          numeric(6,2) not null default 1.5 check (pct_lider >= 0 and pct_lider <= 100),
  pct_lider_proprio  numeric(6,2) not null default 4 check (pct_lider_proprio >= 0 and pct_lider_proprio <= 100),
  updated_at         timestamptz not null default now()
);
alter table equipes_comissao enable row level security;

drop policy if exists "equipes comissao leitura" on equipes_comissao;
create policy "equipes comissao leitura" on equipes_comissao for select
  using (current_user_is_admin() or chefe_user_id = auth.uid());
drop policy if exists "equipes comissao admin grava" on equipes_comissao;
create policy "equipes comissao admin grava" on equipes_comissao for all
  using (current_user_is_admin()) with check (current_user_is_admin());

-- ============================== BLOCO 2: leitura para o lançamento de vendas ==============================
-- Devolve uma linha por pré-posto e uma por líder, com os nomes (login + apelidos, minúsculos) e os percentuais.
-- Representante (portal) recebe lista vazia: só o escritório lança venda.
create or replace function equipes_para_venda()
returns table(papel text, chefe_user_id uuid, chefe_nome text, pessoa_nome text, pessoa_nomes text[],
              pct_pre_posto numeric, pct_lider numeric, pct_lider_proprio numeric)
language sql stable security definer set search_path = public
as $$
  select t.* from (
    select 'pre_posto'::text as papel, ch.user_id as chefe_user_id, ch.nome as chefe_nome, s.nome as pessoa_nome,
           array(select lower(trim(both from s.nome))
                 union select lower(trim(both from ra.apelido)) from representantes_apelidos ra where ra.user_id = s.user_id) as pessoa_nomes,
           coalesce(c.pct_pre_posto, 2.5) as pct_pre_posto, coalesce(c.pct_lider, 1.5) as pct_lider,
           coalesce(c.pct_lider_proprio, 4) as pct_lider_proprio
    from equipes_representantes eq
      join user_roles ch on ch.user_id = eq.chefe_user_id
      join user_roles s on s.user_id = eq.sub_user_id
      left join equipes_comissao c on c.chefe_user_id = eq.chefe_user_id
    union all
    select 'lider'::text, ch.user_id, ch.nome, ch.nome,
           array(select lower(trim(both from ch.nome))
                 union select lower(trim(both from ra.apelido)) from representantes_apelidos ra where ra.user_id = ch.user_id),
           coalesce(c.pct_pre_posto, 2.5), coalesce(c.pct_lider, 1.5), coalesce(c.pct_lider_proprio, 4)
    from user_roles ch
      left join equipes_comissao c on c.chefe_user_id = ch.user_id
    where ch.user_id in (select e2.chefe_user_id from equipes_representantes e2)
  ) t
  where coalesce(current_user_role(), '') <> 'representante';
$$;
grant execute on function equipes_para_venda() to authenticated;

-- ============================== BLOCO 3: conferência ==============================
select to_regclass('public.equipes_comissao') as tabela, (select count(*) from equipes_para_venda()) as linhas_lidas_por_voce;
