-- TRANSFERIR ESTOQUE (SALDO) ENTRE VAREJO E SEM VENDA, NOS DOIS SENTIDOS, E DESFAZER (SÓ ADMINISTRADOR).
--
-- Funções (chamadas pela janela "Transferir estoque" das telas de Estoque):
--   transferir_estoque(p_sentido, p_itens, p_motivo)      p_sentido = 'varejo_para_sv' | 'sv_para_varejo'
--   desfazer_transferencia_estoque(p_id, p_motivo)        só administrador
-- p_itens = [{"codigo": "100388", "quantidade": 10, "armazem": "Nguedes", "processo": "3093-26"}, ...]
--   * armazem é obrigatório nos dois sentidos (destino no Sem Venda / origem no Sem Venda);
--   * processo é opcional.
--
-- Cada chamada roda numa transação só (ou muda tudo, ou nada) e grava uma linha em transferencias_estoque (o histórico).
--
-- Regras (decididas com o usuário em 08/12/2026):
--   * Só sai saldo LIVRE. Varejo: entradas - saídas. Sem Venda: chegou - reservado - vendido, por produto e armazém
--     (mesma conta de svCalcularEstoque no site). Reserva e venda nunca são movidas.
--   * Motivo obrigatório. Quem pode: papel "editor" E acesso ao Sem Venda (mesma regra da transferência de processo).
--   * Número do processo: o do processo de ORIGEM do saldo.
--       - Varejo -> Sem Venda: o processo informado; sem informar, o da entrada mais recente do produto no Varejo;
--         sem nenhuma, "TRANSF-AAAA". Sai do Varejo como movimentação tipo "transferencia" e entra no Sem Venda como
--         processo FINALIZADO (já chegado), no armazém escolhido, sem custo. Se já existe, no mesmo armazém, um processo
--         de transferência com esse número e sem custo, a quantidade é somada nele.
--       - Sem Venda -> Varejo: tira do(s) processo(s) já chegado(s) daquele produto no armazém (o informado primeiro, depois
--         o mais antigo), sem passar do que não está reservado/vendido. Entra no Varejo como "entrada", uma por processo,
--         com o número do processo. Armazém e custo do Sem Venda se perdem.
--   * Produto que o destino não tem é cadastrado lá (cópia da origem).
--   * Desfazer = a transferência no sentido contrário (com as mesmas quantidades, armazéns e processos), marcando a
--     original como desfeita. Falha com mensagem clara se o saldo já foi usado.
--
-- ORDEM: rode este SQL ANTES de publicar o site novo (a janela chama estas funções).
-- Pode rodar de novo (create or replace / if not exists). Rode o script INTEIRO no SQL Editor do Supabase.

-- ---------------------------------------------------------------- histórico
create table if not exists transferencias_estoque (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sentido text not null check (sentido in ('varejo_para_sv', 'sv_para_varejo')),
  itens jsonb not null default '[]'::jsonb,        -- [{codigo, medida, quantidade, armazem, processo}]
  total_unidades integer not null check (total_unidades > 0),
  motivo text not null,
  por text,                                        -- nome de quem fez (user_roles.nome, senão e-mail)
  user_id uuid,
  desfeita_em timestamptz,
  desfeita_por text,
  desfeita_motivo text,
  desfazimento_de uuid references transferencias_estoque(id)   -- preenchido na transferência criada por um "Desfazer"
);
alter table transferencias_estoque enable row level security;
drop policy if exists "transferencias estoque le" on transferencias_estoque;
-- (política de leitura criada mais abaixo, depois da função de permissão)
-- sem política de insert/update/delete: só as funções abaixo (security definer) gravam.
create index if not exists transferencias_estoque_created_idx on transferencias_estoque (created_at desc);

-- ---------------------------------------------------------------- núcleo (interno: não é chamado pelo site)
create or replace function _transferir_estoque_core(p_sentido text, p_itens jsonb, p_motivo text, p_desfaz uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_v2sv boolean := (p_sentido = 'varejo_para_sv');
  v_item jsonb;
  v_cod text; v_qtd int; v_arm text; v_proc text; v_med text;
  v_saldo numeric; v_chegou numeric; v_res numeric; v_resta int; v_tira int; v_pode int; v_lig int; v_noproc int;
  v_chaves text[] := '{}'; v_chave text;
  v_hist jsonb := '[]'::jsonb;
  v_movs text[] := '{}'; v_movid text;
  v_total int := 0; v_novos int := 0; v_n int;
  v_nome text; v_email text;
  r record;
  v_it jsonb; v_novo jsonb; v_falta int; v_q int; v_t int;
  v_alvo_id text; v_alvo_itens jsonb; v_achou boolean;
  c_chegou constant text[] := array['FINALIZADO', 'FATURADO'];
begin
  if p_sentido not in ('varejo_para_sv', 'sv_para_varejo') then raise exception 'Sentido inválido.'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Informe o motivo da transferência.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Informe pelo menos um produto.'; end if;
  if jsonb_array_length(p_itens) > 300 then raise exception 'Muitos produtos de uma vez (máximo 300).'; end if;

  select email, coalesce(nullif(nome, ''), email) into v_email, v_nome from user_roles where user_id = auth.uid();

  for v_item in select value from jsonb_array_elements(p_itens) loop
    v_cod := btrim(coalesce(v_item->>'codigo', ''));
    if coalesce(v_item->>'quantidade', '') !~ '^[0-9]+$' then raise exception 'Quantidade inválida no produto %.', v_cod; end if;
    v_qtd := (v_item->>'quantidade')::int;
    v_arm := nullif(btrim(coalesce(v_item->>'armazem', '')), '');
    v_proc := nullif(btrim(coalesce(v_item->>'processo', '')), '');
    if v_cod = '' then raise exception 'Produto sem código.'; end if;
    if v_qtd < 1 then raise exception 'A quantidade do produto % precisa ser maior que zero.', v_cod; end if;
    if v_arm is null then raise exception 'Escolha o armazém do produto %.', v_cod; end if;

    v_chave := v_cod || '|' || v_arm || '|' || case when v_v2sv then coalesce(v_proc, '') else '' end;
    if v_chave = any (v_chaves) then raise exception 'O produto % aparece repetido (armazém %). Junte as quantidades numa linha só.', v_cod, v_arm; end if;
    v_chaves := v_chaves || v_chave;

    if v_v2sv then
      -- ------------------------------------------------ Varejo -> Sem Venda
      select medida into v_med from produtos where codigo = v_cod;
      if not found then raise exception 'O produto % não existe no Varejo.', v_cod; end if;
      select coalesce(sum(case when tipo = 'entrada' then quantidade else -quantidade end), 0) into v_saldo from movimentos where codigo = v_cod;
      if v_qtd > v_saldo then raise exception 'Produto %: só % un. estão livres no Varejo (pediu %).', v_cod, v_saldo, v_qtd; end if;

      if v_proc is null then
        select nullif(btrim(processo), '') into v_proc from movimentos
        where codigo = v_cod and tipo = 'entrada' and coalesce(btrim(processo), '') <> ''
        order by data desc, created_at desc limit 1;
      end if;
      v_proc := coalesce(v_proc, 'TRANSF-' || to_char(v_hoje, 'YYYY'));

      insert into sv_produtos (codigo, medida, marca, modelo, categoria, carcaca, situacao, ic_iv, pr, cap_carga, created_by)
      select p.codigo, p.medida, nullif(p.marca, ''), nullif(p.modelo, ''), nullif(p.categoria, ''), nullif(p.carcaca, ''),
             coalesce(nullif(p.situacao, ''), 'ATIVO'), nullif(p.ic_iv, ''), nullif(p.pr, ''), nullif(p.cap_carga, ''), auth.uid()
      from produtos p where p.codigo = v_cod and not exists (select 1 from sv_produtos s where s.codigo = p.codigo);
      get diagnostics v_n = row_count;
      v_novos := v_novos + v_n;

      v_movid := 'mov_' || gen_random_uuid()::text;
      insert into movimentos (id, data, tipo, codigo, quantidade, numero, processo, obs, created_by)
      values (v_movid, v_hoje, 'transferencia', v_cod, v_qtd, 'SEM VENDA (' || v_arm || ')', v_proc, 'Transferência p/ Sem Venda (' || v_arm || ')', auth.uid());
      v_movs := v_movs || v_movid;

      -- soma num processo de transferência já existente (mesmo número e armazém, sem custo); senão cria um novo
      v_alvo_id := null;
      select id, itens into v_alvo_id, v_alvo_itens from sv_previsoes
      where numero_processo = v_proc and coalesce(armazem, '') = v_arm and status = any (c_chegou)
        and transferencia is not null and custo_total is null
        and not exists (select 1 from jsonb_array_elements(itens) i where (i->>'custoUnitario') is not null)
      order by created_at limit 1 for update;
      if v_alvo_id is not null then
        v_novo := '[]'::jsonb; v_achou := false;
        for v_it in select value from jsonb_array_elements(v_alvo_itens) loop
          if v_it->>'codigo' = v_cod and not v_achou then
            v_novo := v_novo || jsonb_build_array(jsonb_set(v_it, '{quantidade}', to_jsonb(coalesce((v_it->>'quantidade')::int, 0) + v_qtd)));
            v_achou := true;
          else
            v_novo := v_novo || jsonb_build_array(v_it);
          end if;
        end loop;
        if not v_achou then v_novo := v_novo || jsonb_build_array(jsonb_build_object('codigo', v_cod, 'quantidade', v_qtd)); end if;
        update sv_previsoes set itens = v_novo where id = v_alvo_id;
      else
        insert into sv_previsoes (id, numero_processo, itens, data_chegada, status, armazem, obs, created_by, transferencia)
        values ('svprev_' || replace(gen_random_uuid()::text, '-', ''), v_proc,
                jsonb_build_array(jsonb_build_object('codigo', v_cod, 'quantidade', v_qtd)),
                v_hoje, 'FINALIZADO', v_arm, 'Transferido do Varejo', auth.uid(),
                jsonb_build_object('de', 'varejo', 'em', now(), 'por', v_nome, 'motivo', btrim(p_motivo)));
      end if;

      v_hist := v_hist || jsonb_build_array(jsonb_build_object('codigo', v_cod, 'medida', v_med, 'quantidade', v_qtd, 'armazem', v_arm, 'processo', v_proc));
      v_total := v_total + v_qtd;

    else
      -- ------------------------------------------------ Sem Venda -> Varejo
      select medida into v_med from sv_produtos where codigo = v_cod;
      if not found then raise exception 'O produto % não existe no Sem Venda.', v_cod; end if;

      select coalesce(sum((i->>'quantidade')::int), 0) into v_chegou
      from sv_previsoes p, jsonb_array_elements(p.itens) i
      where p.status = any (c_chegou) and coalesce(p.armazem, '') = v_arm and i->>'codigo' = v_cod;
      select coalesce(sum(rs.quantidade), 0) into v_res
      from sv_reservas rs left join sv_previsoes p on p.id = rs.previsao_id
      where rs.codigo = v_cod and rs.situacao <> 'CANCELADA'
        and ((rs.previsao_id is null and coalesce(rs.armazem, '') = v_arm)
          or (rs.previsao_id is not null and p.status = any (c_chegou) and coalesce(p.armazem, '') = v_arm));
      if v_qtd > v_chegou - v_res then
        raise exception 'Produto % no %: só % un. estão livres (% reservada(s) ou vendida(s) não saem; pediu %).', v_cod, v_arm, v_chegou - v_res, v_res, v_qtd;
      end if;

      insert into produtos (codigo, medida, marca, modelo, categoria, carcaca, situacao, ic_iv, pr, cap_carga)
      select s.codigo, s.medida, s.marca, s.modelo, s.categoria, s.carcaca, coalesce(nullif(s.situacao, ''), 'ATIVO'), s.ic_iv, s.pr, s.cap_carga
      from sv_produtos s where s.codigo = v_cod and not exists (select 1 from produtos p where p.codigo = s.codigo);
      get diagnostics v_n = row_count;
      v_novos := v_novos + v_n;

      v_resta := v_qtd;
      for r in
        select p.id, p.numero_processo, p.itens from sv_previsoes p
        where p.status = any (c_chegou) and coalesce(p.armazem, '') = v_arm
          and exists (select 1 from jsonb_array_elements(p.itens) i where i->>'codigo' = v_cod)
        order by (p.numero_processo = coalesce(v_proc, '')) desc, p.data_chegada nulls last, p.created_at
        for update
      loop
        exit when v_resta <= 0;
        select coalesce(sum((i->>'quantidade')::int), 0) into v_noproc from jsonb_array_elements(r.itens) i where i->>'codigo' = v_cod;
        select coalesce(sum(quantidade), 0) into v_lig from sv_reservas where previsao_id = r.id and codigo = v_cod and situacao <> 'CANCELADA';
        v_pode := v_noproc - v_lig;
        if v_pode <= 0 then continue; end if;
        v_tira := least(v_pode, v_resta);

        v_novo := '[]'::jsonb; v_falta := v_tira;
        for v_it in select value from jsonb_array_elements(r.itens) loop
          if v_it->>'codigo' = v_cod and v_falta > 0 then
            v_q := coalesce((v_it->>'quantidade')::int, 0); v_t := least(v_q, v_falta); v_falta := v_falta - v_t;
            if v_q - v_t > 0 then v_novo := v_novo || jsonb_build_array(jsonb_set(v_it, '{quantidade}', to_jsonb(v_q - v_t))); end if;
          else
            v_novo := v_novo || jsonb_build_array(v_it);
          end if;
        end loop;
        -- processo que ficou sem nenhum item e sem reserva ligada some; se tiver reserva (até cancelada), fica vazio
        if jsonb_array_length(v_novo) = 0 and not exists (select 1 from sv_reservas where previsao_id = r.id) then
          delete from sv_previsoes where id = r.id;
        else
          update sv_previsoes set itens = v_novo where id = r.id;
        end if;

        v_movid := 'mov_' || gen_random_uuid()::text;
        insert into movimentos (id, data, tipo, codigo, quantidade, numero, processo, obs, created_by)
        values (v_movid, v_hoje, 'entrada', v_cod, v_tira, 'SEM VENDA (' || v_arm || ')', r.numero_processo, 'Transferência do Sem Venda (' || v_arm || ')', auth.uid());
        v_movs := v_movs || v_movid;
        v_hist := v_hist || jsonb_build_array(jsonb_build_object('codigo', v_cod, 'medida', v_med, 'quantidade', v_tira, 'armazem', v_arm, 'processo', r.numero_processo));
        v_resta := v_resta - v_tira;
      end loop;
      if v_resta > 0 then
        raise exception 'Produto % no %: não foi possível separar % un. dos processos (reservas ligadas aos processos seguram parte do saldo). Nada foi transferido.', v_cod, v_arm, v_resta;
      end if;
      v_total := v_total + v_qtd;
    end if;
  end loop;

  insert into transferencias_estoque (id, sentido, itens, total_unidades, motivo, por, user_id, desfazimento_de)
  values (v_id, p_sentido, v_hist, v_total, btrim(p_motivo), v_nome, auth.uid(), p_desfaz);

  if p_desfaz is not null then
    update transferencias_estoque set desfeita_em = now(), desfeita_por = v_nome, desfeita_motivo = btrim(p_motivo) where id = p_desfaz;
  end if;

  return jsonb_build_object('id', v_id, 'total', v_total, 'produtos_cadastrados', v_novos, 'movimentos', to_jsonb(v_movs), 'itens', v_hist);
end;
$$;

-- ---------------------------------------------------------------- permissão (liberada em Usuários e acessos > Avançado)
alter table user_roles add column if not exists pode_transferir_estoque boolean not null default false;

create or replace function current_user_pode_transferir_estoque()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_admin or pode_transferir_estoque from user_roles where user_id = auth.uid()), false);
$$;
grant execute on function current_user_pode_transferir_estoque() to authenticated;

create or replace function current_user_pode_varejo()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_admin or coalesce(pode_acessar_varejo, true) from user_roles where user_id = auth.uid()), false);
$$;
grant execute on function current_user_pode_varejo() to authenticated;

drop policy if exists "transferencias estoque le" on transferencias_estoque;
create policy "transferencias estoque le" on transferencias_estoque for select using (current_user_pode_transferir_estoque());

-- ---------------------------------------------------------------- transferir
create or replace function transferir_estoque(p_sentido text, p_itens jsonb, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not current_user_pode_transferir_estoque() then
    raise exception 'Sem permissão para transferir estoque (peça ao administrador para liberar em Usuários e acessos).' using errcode = '42501';
  end if;
  -- o sentido segue o acesso: quem tem Varejo transfere do Varejo para o Sem Venda; quem tem Sem Venda, do Sem Venda para o Varejo
  if p_sentido = 'varejo_para_sv' and not current_user_pode_varejo() then
    raise exception 'Seu acesso não permite transferir do Varejo para o Sem Venda.' using errcode = '42501';
  end if;
  if p_sentido = 'sv_para_varejo' and not current_user_pode_acessar_sem_venda() then
    raise exception 'Seu acesso não permite transferir do Sem Venda para o Varejo.' using errcode = '42501';
  end if;
  return _transferir_estoque_core(p_sentido, p_itens, p_motivo, null);
end;
$$;

-- ---------------------------------------------------------------- desfazer (só administrador)
create or replace function desfazer_transferencia_estoque(p_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t transferencias_estoque%rowtype;
begin
  if not (current_user_is_admin() and current_user_pode_acessar_sem_venda()) then
    raise exception 'Só administrador pode desfazer uma transferência de estoque.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Informe o motivo para desfazer.'; end if;
  select * into v_t from transferencias_estoque where id = p_id for update;
  if not found then raise exception 'Transferência não encontrada.'; end if;
  if v_t.desfeita_em is not null then raise exception 'Esta transferência já foi desfeita.'; end if;
  if v_t.desfazimento_de is not null then raise exception 'Esta linha já é um desfazimento. Para voltar atrás, faça uma nova transferência.'; end if;
  return _transferir_estoque_core(
    case when v_t.sentido = 'varejo_para_sv' then 'sv_para_varejo' else 'varejo_para_sv' end,
    (select coalesce(jsonb_agg(jsonb_build_object('codigo', e->>'codigo', 'quantidade', (e->>'quantidade')::int, 'armazem', e->>'armazem', 'processo', e->>'processo')), '[]'::jsonb)
       from jsonb_array_elements(v_t.itens) e),
    p_motivo, p_id);
end;
$$;

revoke all on function _transferir_estoque_core(text, jsonb, text, uuid) from public, anon, authenticated;
revoke all on function transferir_estoque(text, jsonb, text) from public, anon;
revoke all on function desfazer_transferencia_estoque(uuid, text) from public, anon;
grant execute on function transferir_estoque(text, jsonb, text) to authenticated;
grant execute on function desfazer_transferencia_estoque(uuid, text) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------- confere (as duas públicas com security_definer = true)
select p.proname, p.prosecdef as security_definer, pg_get_function_identity_arguments(p.oid) as argumentos
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('transferir_estoque', 'desfazer_transferencia_estoque', '_transferir_estoque_core')
order by p.proname;
