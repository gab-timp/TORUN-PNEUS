-- SEM VENDA: representante vinculado a um vendedor interno (Administração > Vínculos de representantes).
--
--   1) sv_vendedores ganha user_id: o usuário do sistema dono da carteira desse vendedor (ex.: vendedor "Angela" -> usuário Angela).
--   2) sv_vinculos_representante: liga um representante (usuário com login) a um vendedor interno.
--   3) O representante vinculado VÊ, RESERVA, EDITA, CANCELA e VENDE (inclusive venda parcial) só para os clientes da
--      carteira CRM do usuário do vendedor. Reservas dos outros clientes chegam para ele como "Outro executivo" (produto,
--      quantidade e situação continuam iguais, para o saldo bater), e a lista de clientes dele traz só os vinculados.
--   4) Representante SEM vínculo continua sem poder reservar, e passa a ver as reservas de todos os clientes como "Outro
--      executivo" (antes via os nomes).
--   Não muda nada para editor, gestão, administrador, executivo (carteira própria) nem para quem está em sv_acesso_carteira.
--
-- ORDEM: depende de sem_venda_acesso_carteira_angela_maria.sql já ter rodado. Rode ANTES de publicar o site novo
-- (a tela nova lê sv_vendedores.user_id; sem o SQL, a aba nova avisa e o resto continua funcionando). Pode rodar de novo.
-- Rode o script INTEIRO no SQL Editor do Supabase (mostra só a última consulta, que é a conferência).

-- ---------------------------------------------------------------- 1) usuário dono da carteira do vendedor
alter table sv_vendedores add column if not exists user_id uuid;

-- ---------------------------------------------------------------- 2) vínculo representante -> vendedor
create table if not exists sv_vinculos_representante (
  id uuid primary key default gen_random_uuid(),
  representante_user_id uuid not null references auth.users(id) on delete cascade,
  vendedor_id text not null references sv_vendedores(id) on delete cascade,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (representante_user_id, vendedor_id)
);
alter table sv_vinculos_representante enable row level security;

drop policy if exists "admin ou o proprio le" on sv_vinculos_representante;
create policy "admin ou o proprio le" on sv_vinculos_representante for select
  using (current_user_is_admin() or representante_user_id = auth.uid());

drop policy if exists "admin insere" on sv_vinculos_representante;
create policy "admin insere" on sv_vinculos_representante for insert
  with check (current_user_is_admin());

drop policy if exists "admin atualiza" on sv_vinculos_representante;
create policy "admin atualiza" on sv_vinculos_representante for update
  using (current_user_is_admin()) with check (current_user_is_admin());

drop policy if exists "admin exclui" on sv_vinculos_representante;
create policy "admin exclui" on sv_vinculos_representante for delete
  using (current_user_is_admin());

-- ---------------------------------------------------------------- 3) regras (security definer: não dependem das políticas das tabelas acima)
-- "restrito" = só mexe nos clientes da própria carteira / vinculados: executivo, e representante sem papel no CRM
-- (exceto quem está em sv_acesso_carteira com todas = true).
create or replace function current_user_sv_restrito()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not coalesce((select a.todas from sv_acesso_carteira a where a.user_id = auth.uid()), false)
     and (current_user_crm_papel() = 'executivo'
          or (current_user_role() = 'representante' and current_user_crm_papel() is null));
$$;
grant execute on function current_user_sv_restrito() to authenticated;

-- quem pode gravar reservas: editor; representante com papel de executivo; representante com pelo menos um vínculo
create or replace function current_user_sv_pode_escrever()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select current_user_role() = 'editor'
      or (current_user_role() = 'representante'
          and (current_user_crm_papel() = 'executivo'
               or exists (select 1 from sv_vinculos_representante l where l.representante_user_id = auth.uid())));
$$;
grant execute on function current_user_sv_pode_escrever() to authenticated;

create or replace function current_user_sv_ve_cliente(p_cliente text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not current_user_sv_restrito()
    or exists (
      select 1 from crm_carteira c
      where c.cliente = p_cliente
        and (c.executivo_user_id = auth.uid()
             or c.executivo_user_id in (select unnest(a.carteira_de) from sv_acesso_carteira a where a.user_id = auth.uid())
             or c.executivo_user_id in (select v.user_id from sv_vinculos_representante l
                                        join sv_vendedores v on v.id = l.vendedor_id
                                        where l.representante_user_id = auth.uid() and v.user_id is not null))
    );
$$;
grant execute on function current_user_sv_ve_cliente(text) to authenticated;

-- ---------------------------------------------------------------- 4) políticas de gravação de sv_reservas
drop policy if exists "sem venda insere" on sv_reservas;
create policy "sem venda insere" on sv_reservas for insert
  with check (
    current_user_pode_acessar_sem_venda() and current_user_sv_pode_escrever()
    and current_user_sv_ve_cliente(sv_reservas.cliente)
  );

drop policy if exists "sem venda atualiza" on sv_reservas;
create policy "sem venda atualiza" on sv_reservas for update
  using (
    current_user_pode_acessar_sem_venda() and current_user_sv_pode_escrever()
    and current_user_sv_ve_cliente(sv_reservas.cliente)
  )
  with check (current_user_pode_acessar_sem_venda() and current_user_sv_pode_escrever());

drop policy if exists "sem venda exclui" on sv_reservas;
create policy "sem venda exclui" on sv_reservas for delete
  using (
    current_user_pode_acessar_sem_venda() and current_user_sv_pode_escrever()
    and current_user_sv_ve_cliente(sv_reservas.cliente)
  );

-- ---------------------------------------------------------------- 5) funções vivas: troca só os trechos de papel
-- (a versão viva pode diferir dos arquivos, então pega a definição do banco e troca o trecho; se o texto não for o esperado,
--  para com erro e não altera aquela função)
do $$
declare
  f record;
  v_def text;
  v_novo text;
  v_trocas text[][] := array[
    -- [função, modo (t = texto, r = regex), antigo, novo]
    ['sv_reservas_lista', 't',
     'v_executivo := current_user_crm_papel() = ''executivo'';',
     'v_executivo := current_user_sv_restrito();'],
    ['sv_clientes_do_crm', 'r',
     'current_user_crm_papel\(\) is distinct from ''executivo''\s+or current_user_sv_ve_cliente\(k\.nome\)',
     'current_user_sv_ve_cliente(k.nome)'],
    ['sv_vender_parcial', 't',
     'current_user_pode_acessar_sem_venda() and (current_user_role() = ''editor'' or (current_user_role() = ''representante'' and current_user_crm_papel() = ''executivo''))',
     'current_user_pode_acessar_sem_venda() and current_user_sv_pode_escrever()'],
    ['sv_vender_parcial', 't',
     'if found and current_user_crm_papel() = ''executivo''',
     'if found and current_user_sv_restrito()']
  ];
  i int;
begin
  for i in 1 .. array_length(v_trocas, 1) loop
    for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = v_trocas[i][1]
    loop
      v_def := pg_get_functiondef(f.oid);
      v_novo := case when v_trocas[i][2] = 'r'
                     then regexp_replace(v_def, v_trocas[i][3], v_trocas[i][4])
                     else replace(v_def, v_trocas[i][3], v_trocas[i][4]) end;
      if v_novo = v_def then
        -- já estava com a regra nova (rodou antes)? então não é erro
        if position(v_trocas[i][4] in v_def) > 0 then
          raise notice '% (%): trecho % já ajustado', v_trocas[i][1], f.oid::regprocedure, i;
          continue;
        end if;
        raise exception 'Não consegui ajustar % (texto da função diferente do esperado, trecho %). Nada foi alterado nessa função.', f.oid::regprocedure, i;
      end if;
      execute v_novo;
      raise notice '% (%) ajustada, trecho %', v_trocas[i][1], f.oid::regprocedure, i;
    end loop;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------- confere (rode o script inteiro: mostra só esta consulta)
-- tudo deve vir true
select
  (select count(*) = 4 from pg_policies where tablename = 'sv_vinculos_representante') as politicas_vinculo,
  (select count(*) = 3 from pg_policies where tablename = 'sv_reservas' and cmd in ('INSERT', 'UPDATE', 'DELETE')
     and (coalesce(qual, '') || coalesce(with_check, '')) like '%current_user_sv_pode_escrever%') as politicas_reservas,
  (select bool_and(pg_get_functiondef(p.oid) like '%current_user_sv_restrito%') from pg_proc p
     where p.proname in ('sv_reservas_lista', 'sv_vender_parcial')) as funcoes_ajustadas,
  (select pg_get_functiondef(p.oid) not like '%is distinct from ''executivo''%' from pg_proc p where p.proname = 'sv_clientes_do_crm') as clientes_ajustada;
