-- SEM VENDA: o responsável por uma reserva consegue mexer nela, mesmo que o cliente não seja da carteira dele.
--
-- "Responsável" = (a) o usuário ligado ao VENDEDOR INTERNO da reserva (Administração > Vendedores internos, coluna
--                     sv_vendedores.user_id), ou
--                 (b) o login de REPRESENTANTE cujo nome é o representante da reserva (a reserva guarda só o nome; o
--                     login é o usuário com role "representante" e o mesmo nome em user_roles.nome).
-- Só vale para role "editor" ou "representante": quem é "viewer" (somente consulta) continua só olhando (decisão do usuário).
-- O que o responsável passa a poder fazer nas reservas DELE: ver o cliente (sem "Outro executivo"), Editar (inclusive
-- acrescentar produto a um pedido dele), Cancelar, Confirmar venda (inclusive venda parcial) e gerar o PDF/Excel da reserva.
-- NÃO muda: criar reserva nova, excluir reserva/venda por conta própria, nada do que quem já podia mexer faz hoje.
--
-- Como entra no banco:
--   1) função current_user_sv_responsavel_da_reserva(vendedor, representante)  (+ a do pedido, para acrescentar produto);
--   2) políticas de sv_reservas: ler, inserir (só produto novo em pedido dele) e atualizar ganham o "ou sou o responsável";
--   3) sv_reservas_lista (tira a máscara "Outro executivo"), sv_vender_parcial e sv_clientes_do_crm (o cliente aparece
--      na lista para o PDF/edição) são ajustadas em cima da definição VIVA no banco: se o texto não for o esperado,
--      o script para com erro e não mexe naquela função.
--
-- ORDEM: depende de sem_venda_vinculo_representante_vendedor.sql (e dos anteriores) já terem rodado. Rode ANTES de
-- publicar qualquer coisa (o site não muda). Pode rodar de novo. Rode o script INTEIRO no SQL Editor do Supabase
-- (ele mostra só a última consulta, que é a conferência).
--
-- Para o responsável conseguir usar: o vendedor precisa estar ligado a um usuário (Administração, quadro de vendedores) e o
-- usuário precisa ter acesso ao Sem Venda ("Pode acessar o Sem Venda"). Representante: o nome do login tem que ser igual ao
-- nome escolhido como representante na reserva (maiúsculas e espaços nas pontas não importam).

-- ---------------------------------------------------------------- 1) "essa reserva é minha?"
create or replace function current_user_sv_responsavel_da_reserva(p_vendedor text, p_representante text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(current_user_role() in ('editor', 'representante'), false)
     and (
       (p_vendedor is not null and exists (
          select 1 from sv_vendedores v
          where v.user_id = auth.uid() and lower(btrim(v.nome)) = lower(btrim(p_vendedor))))
       or (p_representante is not null and current_user_role() = 'representante' and exists (
          select 1 from user_roles u
          where u.user_id = auth.uid() and u.role = 'representante' and lower(btrim(u.nome)) = lower(btrim(p_representante))))
     );
$$;
grant execute on function current_user_sv_responsavel_da_reserva(text, text) to authenticated;

-- "algum produto desse pedido é meu?" (para acrescentar um produto novo a um pedido que já é dele)
create or replace function current_user_sv_responsavel_do_pedido(p_pedido text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_pedido is not null and exists (
    select 1 from sv_reservas r
    where r.pedido_id = p_pedido and current_user_sv_responsavel_da_reserva(r.vendedor_interno, r.representante));
$$;
grant execute on function current_user_sv_responsavel_do_pedido(text) to authenticated;

-- ---------------------------------------------------------------- 2) políticas de sv_reservas (excluir não muda)
drop policy if exists "sem venda le" on sv_reservas;
create policy "sem venda le" on sv_reservas for select
  using (
    current_user_pode_acessar_sem_venda()
    and (current_user_sv_ve_cliente(sv_reservas.cliente)
         or current_user_sv_responsavel_da_reserva(sv_reservas.vendedor_interno, sv_reservas.representante))
  );

drop policy if exists "sem venda insere" on sv_reservas;
create policy "sem venda insere" on sv_reservas for insert
  with check (
    current_user_pode_acessar_sem_venda()
    and (
      (current_user_sv_pode_escrever() and current_user_sv_ve_cliente(sv_reservas.cliente))
      or (current_user_sv_responsavel_da_reserva(sv_reservas.vendedor_interno, sv_reservas.representante)
          and current_user_sv_responsavel_do_pedido(sv_reservas.pedido_id))
    )
  );

drop policy if exists "sem venda atualiza" on sv_reservas;
create policy "sem venda atualiza" on sv_reservas for update
  using (
    current_user_pode_acessar_sem_venda()
    and (
      (current_user_sv_pode_escrever() and current_user_sv_ve_cliente(sv_reservas.cliente))
      or current_user_sv_responsavel_da_reserva(sv_reservas.vendedor_interno, sv_reservas.representante)
    )
  )
  with check (
    current_user_pode_acessar_sem_venda()
    and (current_user_sv_pode_escrever() or current_user_role() in ('editor', 'representante'))
  );

-- ---------------------------------------------------------------- 3) funções vivas
do $$
declare
  f record;
  v_def text;
  v_novo text;
  v_trocas text[][] := array[
    -- [função, trecho antigo, trecho novo]
    ['sv_reservas_lista',
     'not current_user_sv_ve_cliente(r.cliente)',
     'not (current_user_sv_ve_cliente(r.cliente) or current_user_sv_responsavel_da_reserva(r.vendedor_interno, r.representante))'],
    ['sv_vender_parcial',
     'current_user_pode_acessar_sem_venda() and current_user_sv_pode_escrever()',
     'current_user_pode_acessar_sem_venda() and (current_user_sv_pode_escrever() or exists (select 1 from sv_reservas rr where rr.id = p_id and current_user_sv_responsavel_da_reserva(rr.vendedor_interno, rr.representante)))'],
    ['sv_vender_parcial',
     'not current_user_sv_ve_cliente(r.cliente)',
     'not (current_user_sv_ve_cliente(r.cliente) or current_user_sv_responsavel_da_reserva(r.vendedor_interno, r.representante))'],
    ['sv_clientes_do_crm',
     'current_user_sv_ve_cliente(k.nome)',
     '(current_user_sv_ve_cliente(k.nome) or exists (select 1 from sv_reservas rr where rr.cliente = k.nome and current_user_sv_responsavel_da_reserva(rr.vendedor_interno, rr.representante)))']
  ];
  i int;
begin
  for i in 1 .. array_length(v_trocas, 1) loop
    for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = v_trocas[i][1]
    loop
      v_def := pg_get_functiondef(f.oid);
      if position(v_trocas[i][3] in v_def) > 0 then
        raise notice '% (%): trecho % já ajustado', v_trocas[i][1], f.oid::regprocedure, i;
        continue;
      end if;
      v_novo := replace(v_def, v_trocas[i][2], v_trocas[i][3]);
      if v_novo = v_def then
        raise exception 'Não consegui ajustar % (texto da função diferente do esperado, trecho %). Nada foi alterado nessa função.', f.oid::regprocedure, i;
      end if;
      execute v_novo;
      raise notice '% (%) ajustada, trecho %', v_trocas[i][1], f.oid::regprocedure, i;
    end loop;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------- confere (rode o script inteiro: mostra só esta consulta)
-- tudo deve vir true; "vendedores_com_usuario" é quantos vendedores internos já estão ligados a um login (sem isso a
-- regra do vendedor não pega ninguém); "logins_representante" são os logins que a regra do representante reconhece.
select
  (select count(*) = 2 from pg_proc where proname in ('current_user_sv_responsavel_da_reserva', 'current_user_sv_responsavel_do_pedido')) as funcoes_novas,
  (select count(*) = 3 from pg_policies where tablename = 'sv_reservas' and cmd in ('SELECT', 'INSERT', 'UPDATE')
     and (coalesce(qual, '') || coalesce(with_check, '')) like '%current_user_sv_responsavel_da_reserva%') as politicas,
  (select bool_and(pg_get_functiondef(p.oid) like '%current_user_sv_responsavel_da_reserva%') from pg_proc p
     where p.proname in ('sv_reservas_lista', 'sv_vender_parcial', 'sv_clientes_do_crm')) as funcoes_ajustadas,
  (select count(*) from sv_vendedores where user_id is not null) as vendedores_com_usuario,
  (select count(*) from user_roles where role = 'representante') as logins_representante;
