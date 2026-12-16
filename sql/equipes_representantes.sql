-- Equipes de representantes: um representante PRINCIPAL enxerga o que os SUBs dele fazem (vendas, comissão,
-- pedidos e propostas, clientes), só para leitura. O sub não enxerga nada do principal.
--
-- RODE CADA BLOCO SOZINHO, NA ORDEM (o Supabase só mostra o resultado da última consulta), ANTES do deploy do site.
-- Nenhum bloco faz UPDATE/DELETE em dado existente, então nenhuma trigger de dados dispara.
-- Para desfazer: rode de novo sql/representantes_apelidos_portal.sql (bloco 3, vendas), sql/performance_rls_current_user_role.sql
-- (política de entregas) e sql/clientes_representantes.sql (política "ver vinculos"), e depois "drop table equipes_representantes".

-- ============================== BLOCO 1: tabela ==============================
-- Um sub tem UM só responsável (sub_user_id é a chave). Só o administrador monta equipes.
create table if not exists equipes_representantes (
  sub_user_id    uuid primary key references user_roles(user_id) on delete cascade,
  chefe_user_id  uuid not null references user_roles(user_id) on delete cascade,
  created_at     timestamptz not null default now(),
  check (sub_user_id <> chefe_user_id)
);
create index if not exists idx_equipes_representantes_chefe on equipes_representantes (chefe_user_id);
alter table equipes_representantes enable row level security;

drop policy if exists "equipes leitura" on equipes_representantes;
create policy "equipes leitura" on equipes_representantes for select
  using (current_user_is_admin() or chefe_user_id = auth.uid());
drop policy if exists "equipes admin grava" on equipes_representantes;
create policy "equipes admin grava" on equipes_representantes for all
  using (current_user_is_admin()) with check (current_user_is_admin());

-- ============================== BLOCO 2: funções ==============================
-- subs de quem está logado (ids)
create or replace function meus_subs()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select sub_user_id from equipes_representantes where chefe_user_id = auth.uid();
$$;
grant execute on function meus_subs() to authenticated;

-- nomes (login + apelidos, minúsculos) dos subs de quem está logado: casa com vendas.vendedor / entregas.vendedor
create or replace function nomes_dos_meus_subs()
returns setof text
language sql stable security definer set search_path = public
as $$
  select lower(trim(both from ur.nome))
  from user_roles ur join equipes_representantes eq on eq.sub_user_id = ur.user_id
  where eq.chefe_user_id = auth.uid() and ur.nome is not null
  union
  select lower(trim(both from ra.apelido))
  from representantes_apelidos ra join equipes_representantes eq on eq.sub_user_id = ra.user_id
  where eq.chefe_user_id = auth.uid();
$$;
grant execute on function nomes_dos_meus_subs() to authenticated;

-- a equipe para o portal: um registro por sub, com os nomes dele
create or replace function minha_equipe()
returns table(user_id uuid, nome text, nomes text[])
language sql stable security definer set search_path = public
as $$
  select ur.user_id, ur.nome,
         array(select lower(trim(both from ur.nome))
               union select lower(trim(both from ra.apelido)) from representantes_apelidos ra where ra.user_id = ur.user_id)
  from equipes_representantes eq join user_roles ur on ur.user_id = eq.sub_user_id
  where eq.chefe_user_id = auth.uid()
  order by ur.nome;
$$;
grant execute on function minha_equipe() to authenticated;

-- ============================== BLOCO 3: vendas ==============================
-- Igual à regra de sql/representantes_apelidos_portal.sql, mais "venda de um sub meu" (vendedor ou sub-representante da venda).
drop policy if exists "representante ve somente suas vendas" on vendas;
create policy "representante ve somente suas vendas" on vendas
  as restrictive
  for select
  using (
    current_user_role() <> 'representante'
    or lower(trim(both from vendas.vendedor)) in (select meus_nomes_representante())
    or lower(trim(both from vendas.vendedor)) in (select nomes_dos_meus_subs())
    or exists (
      select 1
      from jsonb_array_elements(
        case when jsonb_typeof(vendas.sub_representantes) = 'array'
             then vendas.sub_representantes else '[]'::jsonb end
      ) as s
      where lower(trim(both from s->>'nome')) in (select meus_nomes_representante())
         or lower(trim(both from s->>'nome')) in (select nomes_dos_meus_subs())
    )
  );

-- ============================== BLOCO 4: pedidos (entregas) ==============================
alter policy "representante ve proprios pedidos e vendas" on entregas
  using (
    coalesce((select current_user_role()), '') <> 'representante'
    or created_by = (select auth.uid())
    or created_by in (select meus_subs())
    or lower(trim(both from entregas.vendedor)) in (select meus_nomes_representante())
    or lower(trim(both from entregas.vendedor)) in (select nomes_dos_meus_subs())
  );

-- ============================== BLOCO 5: clientes vinculados ==============================
drop policy if exists "ver vinculos" on clientes_representantes;
create policy "ver vinculos" on clientes_representantes for select
  using (coalesce(current_user_role(), '') <> 'representante' or user_id = auth.uid() or user_id in (select meus_subs()));

-- ============================== BLOCO 6: conferência ==============================
select policyname, cmd, permissive from pg_policies
where (tablename = 'vendas' and policyname = 'representante ve somente suas vendas')
   or (tablename = 'entregas' and policyname = 'representante ve proprios pedidos e vendas')
   or (tablename = 'clientes_representantes' and policyname = 'ver vinculos')
   or tablename = 'equipes_representantes';
