-- Corrige o "canceling statement due to statement timeout" (57014) ao carregar vendas e entregas.
--
-- Causa: current_user_role() não era SECURITY DEFINER. Cada chamada lia user_roles passando pelas regras de
-- acesso (RLS) de user_roles, que por sua vez chamam current_user_is_admin(). E as regras de vendas/entregas
-- chamavam essa função uma vez POR LINHA. Medido com o login do usuário: 513 ms para 358 vendas, contra 3,6 ms
-- como administrador do banco.
--
-- O que muda (ninguém passa a ver mais nem menos coisa):
--   1) current_user_role() vira SECURITY DEFINER, igual a current_user_is_admin(). Continua devolvendo só o
--      papel de quem está logado (auth.uid()); apenas deixa de passar pela RLS de user_roles.
--   2) As regras de leitura de vendas e entregas passam a calcular o papel uma vez por consulta, com
--      (select ...), em vez de uma vez por linha. A lógica de cada regra é exatamente a que está no ar.
--
-- Para desfazer (volta ao que está no ar hoje):
--   create or replace function current_user_role() returns text language sql stable as $$
--     select coalesce((select role from user_roles where user_id = auth.uid()), 'editor');
--   $$;
--   e rode de novo sql/vendas_sub_representantes_portal.sql (regra de vendas); as demais regras abaixo voltam
--   trocando "(select current_user_role())" por "current_user_role()" e "(select auth.uid())" por "auth.uid()".

-- 1) Função
create or replace function current_user_role()
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((select role from user_roles where user_id = auth.uid()), 'editor');
$$;

-- 2) Leitura de vendas
alter policy "leitura autenticada" on vendas
  using ((select auth.role()) = 'authenticated');

alter policy "representante ve somente suas vendas" on vendas
  using (
    (select current_user_role()) <> 'representante'
    or exists (
      select 1 from user_roles ur
      where ur.user_id = (select auth.uid())
        and (
          lower(trim(both from ur.nome)) = lower(trim(both from vendas.vendedor))
          or exists (
            select 1
            from jsonb_array_elements(
              case when jsonb_typeof(vendas.sub_representantes) = 'array'
                   then vendas.sub_representantes else '[]'::jsonb end
            ) as s
            where lower(trim(both from ur.nome)) = lower(trim(both from s->>'nome'))
          )
        )
    )
  );

-- 3) Leitura de entregas
alter policy "leitura autenticada" on entregas
  using ((select auth.role()) = 'authenticated');

alter policy "representante ve proprios pedidos e vendas" on entregas
  using (
    coalesce((select current_user_role()), '') <> 'representante'
    or created_by = (select auth.uid())
    or exists (
      select 1 from user_roles ur
      where ur.user_id = (select auth.uid())
        and lower(trim(both from ur.nome)) = lower(trim(both from entregas.vendedor))
    )
  );

-- Confira: as quatro regras de leitura no lugar
select tablename, policyname, permissive, cmd
from pg_policies
where cmd = 'SELECT'
  and tablename in ('vendas', 'entregas')
order by tablename, policyname;
