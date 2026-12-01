-- TRANSFERIR UM PROCESSO DO ESTOQUE PREVISTO ENTRE VAREJO (previsoes) E SEM VENDA (sv_previsoes).
--
-- Duas funções (chamadas pelo botão "Transferir para o Sem Venda" / "Transferir para o Varejo" da janela do processo):
--   transferir_processo_para_sem_venda(p_id, p_armazem, p_status, p_motivo)
--   transferir_processo_para_varejo(p_id, p_status, p_motivo)
--
-- Cada uma roda numa transação só (ou muda tudo, ou nada): cria o processo no outro lado, apaga o da origem e grava
-- uma linha em log_alteracoes (com o motivo). NÃO mexe em estoque: só vale para processo que AINDA NÃO CHEGOU.
--
-- Regras (decididas com o usuário em 01/12/2026):
--   * Processo finalizado (FINALIZADO no Varejo; FINALIZADO ou FATURADO no Sem Venda) não é transferido.
--   * Motivo obrigatório.
--   * Quem pode: papel "editor" E acesso ao Sem Venda (as duas tabelas são escritas aqui, como "security definer").
--   * Sem Venda -> Varejo: bloqueia se existir QUALQUER reserva ligada ao processo (ativa, vendida ou cancelada: a chave
--     estrangeira sv_reservas.previsao_id é "on delete restrict", então até a cancelada impede a exclusão).
--   * Varejo -> Sem Venda: bloqueia se já existir movimentação de estoque com o número do processo (entrada lançada
--     antes de finalizar); mover o processo deixaria essa entrada sem o processo correspondente.
--   * Recusa se o outro lado já tem um processo com o mesmo número.
--   * Produtos que o destino ainda não tem são copiados da origem. Se o produto não existe em lugar nenhum, recusa.
--   * O que não existe no outro lado se perde: armazém e custo (Sem Venda) ao ir para o Varejo; representantes e
--     (a quantidade de contêineres agora existe nos dois lados e vai junto).
--
-- ORDEM: rode este SQL ANTES de publicar o site novo (o botão chama estas funções; sem elas dá erro ao clicar).
-- Pode rodar de novo (create or replace). Rode o script INTEIRO no SQL Editor do Supabase; no fim vem uma conferência.

-- Aviso na ficha do processo: o processo novo guarda de onde veio, quando, quem transferiu e o motivo
-- ({"de": "varejo" | "sem_venda", "em": data/hora, "por": e-mail, "motivo": texto}). Vazio em processo nunca transferido.
alter table previsoes    add column if not exists transferencia jsonb;
alter table sv_previsoes add column if not exists transferencia jsonb;
-- Quantidade de contêineres do processo no Sem Venda (opcional; no Varejo a coluna equivalente já existe).
alter table sv_previsoes add column if not exists quantidade_containers integer check (quantidade_containers is null or quantidade_containers >= 1);

-- ---------------------------------------------------------------- Varejo -> Sem Venda
create or replace function transferir_processo_para_sem_venda(p_id text, p_armazem text, p_status text, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev previsoes%rowtype;
  v_novo_id text := 'svprev_' || replace(gen_random_uuid()::text, '-', '');
  v_cods text[];
  v_falta text;
  v_produtos int := 0;
  v_email text;
  v_nome text;
  -- status do Sem Venda que ainda não chegaram (sem FINALIZADO e FATURADO)
  v_validos constant text[] := array['AGUARDANDO PRONTIDÃO', 'AGUARDANDO EMBARQUE', 'PROCESSO EM AGUA', 'AGUARDANDO PRESENÇA', 'PRESENCIADO', 'NACIONALIZADO, AG RETIRADA DO PORTO'];
begin
  if not (current_user_role() = 'editor' and current_user_pode_acessar_sem_venda()) then
    raise exception 'Sem permissão para transferir processos (precisa editar e ter acesso ao Sem Venda).' using errcode = '42501';
  end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Informe o motivo da transferência.'; end if;
  if coalesce(btrim(p_armazem), '') = '' then raise exception 'Escolha o armazém no Sem Venda.'; end if;
  if p_status is null or not (p_status = any (v_validos)) then raise exception 'Status inválido para um processo que ainda não chegou no Sem Venda.'; end if;

  select * into v_prev from previsoes where id = p_id for update;
  if not found then raise exception 'Processo não encontrado no Varejo (talvez já tenha sido transferido ou excluído). Atualize a página.'; end if;
  if v_prev.status = 'FINALIZADO' then raise exception 'Processo finalizado não pode ser transferido.'; end if;

  if exists (select 1 from sv_previsoes where numero_processo = v_prev.numero_processo) then
    raise exception 'O Sem Venda já tem um processo com o número %. Não dá para transferir.', v_prev.numero_processo;
  end if;
  if coalesce(btrim(v_prev.numero_processo), '') <> '' and exists (select 1 from movimentos where processo = v_prev.numero_processo) then
    raise exception 'O processo % já tem movimentações de estoque no Varejo com esse número. Finalize o processo ou acerte as entradas antes de transferir.', v_prev.numero_processo;
  end if;

  select coalesce(array_agg(distinct e->>'codigo') filter (where e->>'codigo' is not null), '{}') into v_cods
  from jsonb_array_elements(coalesce(v_prev.itens, '[]'::jsonb)) e;

  -- produto que não existe nem no Varejo nem no Sem Venda: recusa (senão o processo chega com item "removido")
  select string_agg(c, ', ') into v_falta
  from unnest(v_cods) c
  where not exists (select 1 from produtos p where p.codigo = c) and not exists (select 1 from sv_produtos s where s.codigo = c);
  if v_falta is not null then raise exception 'Produto(s) sem cadastro no Varejo e no Sem Venda: %. Corrija o cadastro antes de transferir.', v_falta; end if;

  insert into sv_produtos (codigo, medida, marca, modelo, categoria, carcaca, situacao, ic_iv, pr, cap_carga, created_by)
  select p.codigo, p.medida, nullif(p.marca, ''), nullif(p.modelo, ''), nullif(p.categoria, ''), nullif(p.carcaca, ''),
         coalesce(nullif(p.situacao, ''), 'ATIVO'), nullif(p.ic_iv, ''), nullif(p.pr, ''), nullif(p.cap_carga, ''), auth.uid()
  from produtos p
  where p.codigo = any (v_cods) and not exists (select 1 from sv_produtos s where s.codigo = p.codigo);
  get diagnostics v_produtos = row_count;

  select email, coalesce(nullif(nome, ''), email) into v_email, v_nome from user_roles where user_id = auth.uid();
  insert into sv_previsoes (id, numero_processo, itens, data_chegada, status, armazem, obs, dtc, created_by, quantidade_containers, transferencia)
  values (v_novo_id, v_prev.numero_processo, coalesce(v_prev.itens, '[]'::jsonb), v_prev.data_chegada, p_status, btrim(p_armazem), v_prev.obs, coalesce(v_prev.dtc, false), auth.uid(), v_prev.quantidade_containers,
          jsonb_build_object('de', 'varejo', 'em', now(), 'por', v_nome, 'motivo', btrim(p_motivo)));

  delete from previsoes where id = p_id;

  insert into log_alteracoes (tabela, registro_id, acao, motivo, descricao, user_id, user_email)
  values ('previsoes', p_id, 'exclusao', btrim(p_motivo),
          'Processo ' || v_prev.numero_processo || ' transferido para o Sem Venda (armazém ' || btrim(p_armazem) || ', status ' || p_status || ', novo id ' || v_novo_id || ')',
          auth.uid(), v_email);

  return jsonb_build_object('numero_processo', v_prev.numero_processo, 'novo_id', v_novo_id, 'itens', jsonb_array_length(coalesce(v_prev.itens, '[]'::jsonb)), 'produtos_cadastrados', v_produtos);
end;
$$;

-- ---------------------------------------------------------------- Sem Venda -> Varejo
create or replace function transferir_processo_para_varejo(p_id text, p_status text, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev sv_previsoes%rowtype;
  v_novo_id text := 'prev_' || replace(gen_random_uuid()::text, '-', '');
  v_cods text[];
  v_falta text;
  v_produtos int := 0;
  v_email text;
  v_nome text;
  v_ativas int;
  v_canceladas int;
  v_pedidos text;
  v_itens jsonb;
  -- status do Varejo que ainda não chegaram (sem FINALIZADO)
  v_validos constant text[] := array['AGUARDANDO PRONTIDÃO', 'AGUARDANDO EMBARQUE', 'PROCESSO EM AGUA', 'AGUARDANDO PRESENÇA', 'PRESENCIADO', 'NACIONALIZADO, AG RETIRADA DO PORTO'];
begin
  if not (current_user_role() = 'editor' and current_user_pode_acessar_sem_venda()) then
    raise exception 'Sem permissão para transferir processos (precisa editar e ter acesso ao Sem Venda).' using errcode = '42501';
  end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Informe o motivo da transferência.'; end if;
  if p_status is null or not (p_status = any (v_validos)) then raise exception 'Status inválido para um processo que ainda não chegou no Varejo.'; end if;

  select * into v_prev from sv_previsoes where id = p_id for update;
  if not found then raise exception 'Processo não encontrado no Sem Venda (talvez já tenha sido transferido ou excluído). Atualize a página.'; end if;
  if v_prev.status in ('FINALIZADO', 'FATURADO') then raise exception 'Processo finalizado não pode ser transferido.'; end if;

  select count(*) filter (where situacao in ('ATIVA', 'VENDIDA')), count(*) filter (where situacao = 'CANCELADA'),
         string_agg(distinct '#' || numero_pedido::text, ', ') filter (where numero_pedido is not null)
    into v_ativas, v_canceladas, v_pedidos
  from sv_reservas where previsao_id = p_id;
  if v_ativas > 0 then
    raise exception 'O processo % tem % reserva(s) ou venda(s) ligada(s)%. Cancele as reservas ou desfaça as vendas antes de transferir.',
      v_prev.numero_processo, v_ativas, case when v_pedidos is not null then ' (pedidos ' || v_pedidos || ')' else '' end;
  end if;
  if v_canceladas > 0 then
    raise exception 'O processo % tem % reserva(s) cancelada(s) ligada(s) a ele, e elas impedem a transferência (o histórico delas fica preso ao processo). Exclua essas reservas canceladas antes.', v_prev.numero_processo, v_canceladas;
  end if;

  if exists (select 1 from previsoes where numero_processo = v_prev.numero_processo) then
    raise exception 'O Varejo já tem um processo com o número %. Não dá para transferir.', v_prev.numero_processo;
  end if;

  select coalesce(array_agg(distinct e->>'codigo') filter (where e->>'codigo' is not null), '{}') into v_cods
  from jsonb_array_elements(coalesce(v_prev.itens, '[]'::jsonb)) e;

  select string_agg(c, ', ') into v_falta
  from unnest(v_cods) c
  where not exists (select 1 from sv_produtos s where s.codigo = c) and not exists (select 1 from produtos p where p.codigo = c);
  if v_falta is not null then raise exception 'Produto(s) sem cadastro no Sem Venda e no Varejo: %. Corrija o cadastro antes de transferir.', v_falta; end if;

  insert into produtos (codigo, medida, marca, modelo, categoria, carcaca, situacao, ic_iv, pr, cap_carga)
  select s.codigo, s.medida, s.marca, s.modelo, s.categoria, s.carcaca, coalesce(nullif(s.situacao, ''), 'ATIVO'), s.ic_iv, s.pr, s.cap_carga
  from sv_produtos s
  where s.codigo = any (v_cods) and not exists (select 1 from produtos p where p.codigo = s.codigo);
  get diagnostics v_produtos = row_count;

  -- o custo unitário dos itens só existe no Sem Venda: sai junto
  select coalesce(jsonb_agg(e - 'custoUnitario'), '[]'::jsonb) into v_itens
  from jsonb_array_elements(coalesce(v_prev.itens, '[]'::jsonb)) e;

  select email, coalesce(nullif(nome, ''), email) into v_email, v_nome from user_roles where user_id = auth.uid();
  insert into previsoes (id, numero_processo, itens, data_chegada, status, obs, dtc, created_by, quantidade_containers, transferencia)
  values (v_novo_id, v_prev.numero_processo, v_itens, v_prev.data_chegada, p_status, v_prev.obs, coalesce(v_prev.dtc, false), auth.uid(), v_prev.quantidade_containers,
          jsonb_build_object('de', 'sem_venda', 'em', now(), 'por', v_nome, 'motivo', btrim(p_motivo)));

  delete from sv_previsoes where id = p_id;

  insert into log_alteracoes (tabela, registro_id, acao, motivo, descricao, user_id, user_email)
  values ('sv_previsoes', p_id, 'exclusao', btrim(p_motivo),
          'Processo ' || v_prev.numero_processo || ' transferido para o Varejo (status ' || p_status || ', novo id ' || v_novo_id || ')',
          auth.uid(), v_email);

  return jsonb_build_object('numero_processo', v_prev.numero_processo, 'novo_id', v_novo_id, 'itens', jsonb_array_length(v_itens), 'produtos_cadastrados', v_produtos);
end;
$$;

revoke all on function transferir_processo_para_sem_venda(text, text, text, text) from public, anon;
revoke all on function transferir_processo_para_varejo(text, text, text) from public, anon;
grant execute on function transferir_processo_para_sem_venda(text, text, text, text) to authenticated;
grant execute on function transferir_processo_para_varejo(text, text, text) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------- confere (as duas devem aparecer, security definer = true)
select p.proname, p.prosecdef as security_definer, pg_get_function_identity_arguments(p.oid) as argumentos
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('transferir_processo_para_sem_venda', 'transferir_processo_para_varejo')
order by p.proname;
