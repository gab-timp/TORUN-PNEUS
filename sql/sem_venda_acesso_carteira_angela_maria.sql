-- SEM VENDA: acesso especial às carteiras (só no Sem Venda; a carteira no CRM não muda).
--   * Angela: vê e reserva/edita/cancela/vende para QUALQUER cliente, de todas as carteiras.
--   * Maria Eduarda Fagundes: vê e reserva/edita/cancela/vende para os clientes da carteira da Angela (além dos dela).
-- Como funciona: tabela sv_acesso_carteira (quem tem acesso extra) + função current_user_sv_ve_cliente(cliente), que passa
-- a ser a única regra de "esse cliente é meu" nas políticas de sv_reservas, em sv_reservas_lista(), em sv_clientes_do_crm()
-- e em sv_vender_parcial(). Quem não está na tabela continua exatamente como hoje (executivo só a própria carteira).
-- Para liberar mais alguém no futuro: inserir uma linha em sv_acesso_carteira (todas = true, ou carteira_de = ids de executivos).
--
-- ORDEM: depende de sem_venda_representante_executivo_reserva.sql já ter rodado. Pode rodar de novo.
-- Rode o script INTEIRO no SQL Editor do Supabase (mostra só a última consulta, que é a conferência).

-- ---------------------------------------------------------------- 1) tabela do acesso extra
create table if not exists sv_acesso_carteira (
  user_id uuid primary key,
  todas boolean not null default false,
  carteira_de uuid[] not null default '{}',
  obs text
);
alter table sv_acesso_carteira enable row level security;  -- sem política: só as funções (security definer) e o SQL Editor mexem

-- ---------------------------------------------------------------- 2) regra única "posso ver/mexer nesse cliente?"
create or replace function current_user_sv_ve_cliente(p_cliente text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    current_user_crm_papel() is distinct from 'executivo'
    or exists (select 1 from sv_acesso_carteira a where a.user_id = auth.uid() and a.todas)
    or exists (
      select 1 from crm_carteira c
      where c.cliente = p_cliente
        and (c.executivo_user_id = auth.uid()
             or c.executivo_user_id in (select unnest(a.carteira_de) from sv_acesso_carteira a where a.user_id = auth.uid()))
    );
$$;
grant execute on function current_user_sv_ve_cliente(text) to authenticated;

-- ---------------------------------------------------------------- 3) quem tem o acesso extra (procura pelo nome em user_roles)
do $$
declare
  v_angela uuid;
  v_maria uuid;
  n int;
begin
  select count(*) into n from user_roles where nome ilike 'angela%';
  if n <> 1 then
    raise exception 'Achei % usuários com nome começando em "Angela" (esperava 1). Veja: select user_id, nome, email from user_roles where nome ilike ''%%angela%%'';', n;
  end if;
  select user_id into v_angela from user_roles where nome ilike 'angela%';

  select count(*) into n from user_roles where nome ilike 'maria eduarda%';
  if n <> 1 then
    raise exception 'Achei % usuários com nome começando em "Maria Eduarda" (esperava 1). Veja: select user_id, nome, email from user_roles where nome ilike ''%%maria%%'';', n;
  end if;
  select user_id into v_maria from user_roles where nome ilike 'maria eduarda%';

  insert into sv_acesso_carteira (user_id, todas, carteira_de, obs)
  values (v_angela, true, '{}', 'Angela: todas as carteiras no Sem Venda')
  on conflict (user_id) do update set todas = true, obs = excluded.obs;

  insert into sv_acesso_carteira (user_id, todas, carteira_de, obs)
  values (v_maria, false, array[v_angela], 'Maria Eduarda: carteira da Angela no Sem Venda')
  on conflict (user_id) do update set carteira_de = excluded.carteira_de, obs = excluded.obs;
end $$;

-- ---------------------------------------------------------------- 4) políticas de sv_reservas (mesmas de antes, trocando só a regra da carteira)
drop policy if exists "sem venda le" on sv_reservas;
create policy "sem venda le" on sv_reservas for select
  using (current_user_pode_acessar_sem_venda() and current_user_sv_ve_cliente(sv_reservas.cliente));

drop policy if exists "sem venda insere" on sv_reservas;
create policy "sem venda insere" on sv_reservas for insert
  with check (
    current_user_pode_acessar_sem_venda()
    and (current_user_role() = 'editor' or (current_user_role() = 'representante' and current_user_crm_papel() = 'executivo'))
    and current_user_sv_ve_cliente(sv_reservas.cliente)
  );

drop policy if exists "sem venda atualiza" on sv_reservas;
create policy "sem venda atualiza" on sv_reservas for update
  using (
    current_user_pode_acessar_sem_venda()
    and (current_user_role() = 'editor' or (current_user_role() = 'representante' and current_user_crm_papel() = 'executivo'))
    and current_user_sv_ve_cliente(sv_reservas.cliente)
  )
  with check (
    current_user_pode_acessar_sem_venda()
    and (current_user_role() = 'editor' or (current_user_role() = 'representante' and current_user_crm_papel() = 'executivo'))
  );

drop policy if exists "sem venda exclui" on sv_reservas;
create policy "sem venda exclui" on sv_reservas for delete
  using (
    current_user_pode_acessar_sem_venda()
    and (current_user_role() = 'editor' or (current_user_role() = 'representante' and current_user_crm_papel() = 'executivo'))
    and current_user_sv_ve_cliente(sv_reservas.cliente)
  );

-- ---------------------------------------------------------------- 5) funções vivas: troca só a checagem da carteira
-- (a versão viva pode diferir dos arquivos, então em vez de reescrever pega a definição do banco e troca o trecho)
do $$
declare
  f record;
  v_def text;
  v_novo text;
  v_trocas text[][] := array[
    -- [função, trecho antigo, trecho novo]
    ['sv_reservas_lista',
     'not exists (select 1 from crm_carteira c where c.cliente = r.cliente and c.executivo_user_id = auth.uid())',
     'not current_user_sv_ve_cliente(r.cliente)'],
    ['sv_clientes_do_crm',
     'exists (select 1 from crm_carteira w where w.cliente = k.nome and w.executivo_user_id = auth.uid())',
     'current_user_sv_ve_cliente(k.nome)'],
    ['sv_vender_parcial',
     'not exists (select 1 from crm_carteira c where c.cliente = r.cliente and c.executivo_user_id = auth.uid())',
     'not current_user_sv_ve_cliente(r.cliente)']
  ];
  i int;
begin
  for i in 1 .. array_length(v_trocas, 1) loop
    for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = v_trocas[i][1]
    loop
      v_def := pg_get_functiondef(f.oid);
      if position('current_user_sv_ve_cliente' in v_def) > 0 then
        raise notice '% (%) já usa a regra nova, nada a fazer', v_trocas[i][1], f.oid::regprocedure;
        continue;
      end if;
      v_novo := replace(v_def, v_trocas[i][2], v_trocas[i][3]);
      if v_novo = v_def then
        raise exception 'Não consegui ajustar % (texto da função diferente do esperado). Nada foi alterado nessa função.', f.oid::regprocedure;
      end if;
      execute v_novo;
      raise notice '% (%) ajustada', v_trocas[i][1], f.oid::regprocedure;
    end loop;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------- confere (rode o script inteiro: mostra só esta consulta)
-- As 3 funções devem vir true; abaixo, os dois usuários com o papel de cada um (precisam ser editor, ou representante + executivo).
select
  (select count(*) = 4 from pg_policies where tablename = 'sv_reservas'
     and (qual like '%current_user_sv_ve_cliente%' or with_check like '%current_user_sv_ve_cliente%')) as politicas_com_regra_nova,
  (select bool_and(pg_get_functiondef(p.oid) like '%current_user_sv_ve_cliente%') from pg_proc p
     where p.proname in ('sv_reservas_lista', 'sv_clientes_do_crm', 'sv_vender_parcial')) as funcoes_ajustadas,
  (select string_agg(u.nome || ' | role=' || coalesce(u.role, '-') || ' | crm_papel=' || coalesce(u.crm_papel, '-')
                     || ' | todas=' || a.todas || ' | carteira_de=' || coalesce(array_to_string(a.carteira_de, ','), ''), E'\n')
     from sv_acesso_carteira a join user_roles u on u.user_id = a.user_id) as acessos;
