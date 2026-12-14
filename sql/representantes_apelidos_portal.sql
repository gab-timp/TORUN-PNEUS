-- Portal do representante passa a reconhecer os APELIDOS (ex.: "Fran" = "FRANCIANE") nas vendas.
--
-- Problema (14/12/2026): a tela Comissões (admin) junta "Fran" e "FRANCIANE"; o portal e a política de acesso de
-- "vendas" só aceitavam o nome exato do login. Em dezembro a FRANCIANE via R$ 183,27 no portal contra R$ 201,19 na tela
-- de Comissões (2 vendas lançadas como "FRANCIANE" ficavam escondidas).
--
-- Rode CADA bloco sozinho, na ordem, ANTES do deploy do site (o site novo chama meus_nomes_representante()).

-- ============================== BLOCO 1: apelidos da FRANCIANE ==============================
-- Cadastra as duas grafias pra ela (não faz mal repetir o nome do login; a função junta tudo sem duplicar).
insert into representantes_apelidos (user_id, apelido)
select user_id, a from user_roles, unnest(array['Fran', 'FRANCIANE']) as a
where email = 'varejo@timptrade.com.br'
on conflict do nothing;

-- conferência do bloco 1 (rode sozinha): deve voltar 2 linhas
-- select ra.apelido, ur.nome, ur.email from representantes_apelidos ra join user_roles ur using (user_id);

-- ============================== BLOCO 2: função com os nomes de quem está logado ==============================
-- Nome do login + apelidos, em minúsculas e sem espaços nas pontas. SECURITY DEFINER porque a tabela de apelidos
-- não tem política de leitura (só funções leem).
create or replace function meus_nomes_representante()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select lower(trim(both from nome)) from user_roles where user_id = auth.uid() and nome is not null
  union
  select lower(trim(both from apelido)) from representantes_apelidos where user_id = auth.uid();
$$;
grant execute on function meus_nomes_representante() to authenticated;

-- ============================== BLOCO 3: política de acesso de "vendas" ==============================
-- Igual à de sql/vendas_sub_representantes_portal.sql, trocando "nome do login" por "nome do login + apelidos".
drop policy if exists "representante ve somente suas vendas" on vendas;
create policy "representante ve somente suas vendas" on vendas
  as restrictive
  for select
  using (
    current_user_role() <> 'representante'
    or lower(trim(both from vendas.vendedor)) in (select meus_nomes_representante())
    or exists (
      select 1
      from jsonb_array_elements(
        case when jsonb_typeof(vendas.sub_representantes) = 'array'
             then vendas.sub_representantes else '[]'::jsonb end
      ) as s
      where lower(trim(both from s->>'nome')) in (select meus_nomes_representante())
    )
  );

-- conferência do bloco 3 (rode sozinha)
-- select policyname, cmd, permissive, qual from pg_policies
-- where tablename = 'vendas' and policyname = 'representante ve somente suas vendas';
