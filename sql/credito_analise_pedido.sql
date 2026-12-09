-- ANÁLISE DE CRÉDITO DO PEDIDO COM DEVOLUTIVA -- decidido com o usuario em 09/12/2026 (mockup credito-analise-devolutiva).
--
-- Muda a trava de boleto de ontem (sql/credito_boleto_pedido_representante.sql):
--   * Pedido de BOLETO do representante que passa do limite DISPONÍVEL deixa de ser barrado. Ele é gravado na etapa
--     ANALISE_CREDITO com credito_status = 'em_analise' e credito_excede = quanto passa do disponível.
--     O valor dele continua consumindo o limite do cliente desde a entrada (como qualquer pedido de boleto).
--   * Cliente SEM limite liberado e análise VENCIDA continuam barrando o pedido (mensagem "Crédito: ...").
--     A análise vencida vira aviso em "Meu desempenho" do representante (credito_validades_meus_clientes).
--   * O financeiro decide pela função decidir_credito_pedido:
--       aprovado -> etapa AUTORIZACAO_GERENCIA ("Pedido confirmado"), limite do cliente não muda;
--       majorado -> grava o novo limite e a validade (clientes + credito_analises) e vai para AUTORIZACAO_GERENCIA;
--       negado   -> volta para ENTRADA marcado "negado" (motivo e explicação obrigatórios). Pedido negado NÃO consome limite.
--   * Cada decisão fica em credito_pedido_eventos (histórico do pedido). O representante lê só os eventos dos pedidos dele.
--   * Pedido negado só avança no boleto se o representante editar (reduzir itens / trocar a forma de pagamento): ao
--     gravar, a trava confere de novo e ou libera ou manda de novo para análise. Mudar a forma para não-boleto limpa a marca.
--   * Pedido em análise não sai da coluna por arrasto: tem que aprovar ou negar pela janela do pedido.
--
-- O representante NUNCA escreve as colunas credito_*: a trigger devolve o valor antigo (ou vazio no insert) antes de calcular.
--
-- RODE sql/credito_boleto_pedido_representante.sql e sql/clientes_representantes.sql ANTES (já rodados em 09/12/2026).
-- RODE ESTE ARQUIVO ANTES de publicar o site (o site lê credito_status em entregas e chama as funções novas).
-- Pode rodar de novo à vontade. Não faz UPDATE em nenhuma linha existente de entregas (nenhuma trigger de dados dispara).

begin;

-- 1) colunas novas em entregas ---------------------------------------------------------
alter table entregas add column if not exists credito_status text;
alter table entregas add column if not exists credito_excede numeric;
alter table entregas add column if not exists credito_decidido_em timestamptz;
alter table entregas add column if not exists credito_decidido_por text;
alter table entregas add column if not exists credito_motivo text;
alter table entregas add column if not exists credito_obs text;
alter table entregas add column if not exists credito_limite_novo numeric;
alter table entregas add column if not exists credito_validade_nova date;
alter table entregas add column if not exists credito_email_em timestamptz;

alter table entregas drop constraint if exists entregas_credito_status_check;
alter table entregas add constraint entregas_credito_status_check
  check (credito_status is null or credito_status in ('em_analise', 'aprovado', 'majorado', 'negado'));

-- 2) histórico por pedido ----------------------------------------------------------------
create table if not exists credito_pedido_eventos (
  id uuid primary key default gen_random_uuid(),
  entrega_id text not null references entregas(id) on delete cascade,
  evento text not null check (evento in ('enviado', 'aprovado', 'majorado', 'negado')),
  excede numeric,
  limite_anterior numeric,
  limite_novo numeric,
  validade_nova date,
  motivo text,
  observacao text,
  user_email text,
  created_at timestamptz not null default now()
);
create index if not exists idx_credito_pedido_eventos_entrega on credito_pedido_eventos (entrega_id, created_at);

alter table credito_pedido_eventos enable row level security;
-- quem enxerga o pedido enxerga o histórico dele (a política de entregas já limita o representante aos pedidos dele)
drop policy if exists "leitura por pedido" on credito_pedido_eventos;
create policy "leitura por pedido" on credito_pedido_eventos
  for select to authenticated
  using (exists (select 1 from entregas e where e.id = credito_pedido_eventos.entrega_id));
-- sem policy de escrita: só as funções abaixo (security definer) gravam

-- 3) documentos enviados pelo representante (análise vencida) -------------------------
create table if not exists credito_docs_enviados (
  id uuid primary key default gen_random_uuid(),
  cliente text not null references clientes(nome) on update cascade on delete cascade,
  user_id uuid not null default auth.uid(),
  validade_ref date,
  created_at timestamptz not null default now()
);
create index if not exists idx_credito_docs_enviados_cliente on credito_docs_enviados (cliente, created_at desc);
alter table credito_docs_enviados enable row level security;
drop policy if exists "leitura interna" on credito_docs_enviados;
create policy "leitura interna" on credito_docs_enviados
  for select to authenticated
  using (coalesce(current_user_role(), '') <> 'representante');

-- 4) pedidos de boleto sem venda: pedido NEGADO não consome limite ----------------------
create or replace function pedidos_boleto_nao_faturados(p_nomes text[], p_excluir_entrega text default null)
returns table(cliente text, valor numeric)
language sql
stable
security definer
set search_path = public
as $$
  select e.cliente,
         coalesce(sum(
           (select coalesce(sum(coalesce(
                     nullif(i->>'valorTotal', '')::numeric,
                     nullif(i->>'quantidade', '')::numeric * nullif(i->>'valorUnitario', '')::numeric,
                     0)), 0)
              from jsonb_array_elements(coalesce(e.itens, '[]'::jsonb)) i)
         ), 0) as valor
  from entregas e
  where e.cliente = any(p_nomes)
    and not coalesce(e.cancelado, false)
    and e.etapa not in ('PRE_VENDA', 'DECLINADA', 'FINALIZADOS', 'FINANCEIRO')
    and coalesce(e.credito_status, '') <> 'negado'
    and upper(coalesce(e.forma_pagamento, '')) like 'BOLETO%'
    and (p_excluir_entrega is null or e.id <> p_excluir_entrega)
    and not exists (
      select 1 from vendas v
      where v.cliente = e.cliente
        and (
          (ltrim(regexp_replace(coalesce(v.numero_nf_venda, ''), '\D', '', 'g'), '0') <> ''
            and ltrim(regexp_replace(coalesce(v.numero_nf_venda, ''), '\D', '', 'g'), '0')
              = ltrim(regexp_replace(coalesce(e.numero_nf, ''), '\D', '', 'g'), '0'))
          or
          (ltrim(regexp_replace(coalesce(v.numero_pedido, ''), '\D', '', 'g'), '0') <> ''
            and ltrim(regexp_replace(coalesce(v.numero_pedido, ''), '\D', '', 'g'), '0')
              = ltrim(regexp_replace(coalesce(e.numero_pedido, ''), '\D', '', 'g'), '0'))
        )
    )
  group by e.cliente;
$$;
grant execute on function pedidos_boleto_nao_faturados(text[], text) to authenticated;

-- 5) a trava vira "manda para análise" -----------------------------------------------------
create or replace function travar_boleto_credito_representante()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  v_valor numeric;
  v_rep boolean := coalesce(current_user_role(), '') = 'representante';
  v_boleto boolean := upper(coalesce(NEW.forma_pagamento, '')) like 'BOLETO%';
begin
  -- 1) o representante não escreve nas colunas de crédito: vazio no insert, valor antigo no update
  if v_rep then
    if TG_OP = 'INSERT' then
      NEW.credito_status := null; NEW.credito_excede := null; NEW.credito_decidido_em := null;
      NEW.credito_decidido_por := null; NEW.credito_motivo := null; NEW.credito_obs := null;
      NEW.credito_limite_novo := null; NEW.credito_validade_nova := null; NEW.credito_email_em := null;
    else
      NEW.credito_status := OLD.credito_status; NEW.credito_excede := OLD.credito_excede;
      NEW.credito_decidido_em := OLD.credito_decidido_em; NEW.credito_decidido_por := OLD.credito_decidido_por;
      NEW.credito_motivo := OLD.credito_motivo; NEW.credito_obs := OLD.credito_obs;
      NEW.credito_limite_novo := OLD.credito_limite_novo; NEW.credito_validade_nova := OLD.credito_validade_nova;
      NEW.credito_email_em := OLD.credito_email_em;
    end if;
  end if;

  -- 2) pedido esperando análise de crédito não sai da coluna por arrasto nem por edição da etapa:
  --    só a função decidir_credito_pedido (que troca o status junto) ou o cancelamento
  if TG_OP = 'UPDATE' and OLD.credito_status = 'em_analise' and NEW.credito_status = 'em_analise'
     and NEW.etapa <> 'ANALISE_CREDITO' and not coalesce(NEW.cancelado, false) and v_boleto then
    raise exception 'Este pedido está aguardando a análise de crédito. Aprove ou negue pela janela do pedido.';
  end if;

  -- 3) deixou de ser boleto: a análise pendente e a marca de negado perdem o sentido
  if TG_OP = 'UPDATE' and not v_boleto and NEW.credito_status in ('em_analise', 'negado') then
    NEW.credito_status := null; NEW.credito_excede := null;
    if NEW.etapa = 'ANALISE_CREDITO' then NEW.etapa := 'ENTRADA'; end if;
  end if;

  -- 4) pedido negado no boleto não passa de Pedido (ENTRADA) enquanto não for ajustado
  if NEW.credito_status = 'negado' and v_boleto and not coalesce(NEW.cancelado, false)
     and NEW.etapa not in ('PRE_VENDA', 'ENTRADA', 'DECLINADA') then
    raise exception 'Crédito negado para este pedido. Reduza os itens, troque a forma de pagamento ou cancele o pedido.';
  end if;

  -- daqui para baixo, só o login de representante é conferido (escritório e scripts não são barrados)
  if not v_rep then return NEW; end if;
  if coalesce(NEW.cancelado, false) then return NEW; end if;
  if NEW.etapa in ('PRE_VENDA', 'DECLINADA') then return NEW; end if;
  if not v_boleto then return NEW; end if;
  -- pedido já em andamento só é conferido de novo se mudou a forma de pagamento ou os itens
  if TG_OP = 'UPDATE'
     and OLD.etapa not in ('PRE_VENDA', 'DECLINADA')
     and OLD.forma_pagamento is not distinct from NEW.forma_pagamento
     and OLD.itens is not distinct from NEW.itens then
    return NEW;
  end if;

  select coalesce(sum(coalesce(
           nullif(i->>'valorTotal', '')::numeric,
           nullif(i->>'quantidade', '')::numeric * nullif(i->>'valorUnitario', '')::numeric,
           0)), 0)
    into v_valor
    from jsonb_array_elements(coalesce(NEW.itens, '[]'::jsonb)) i;

  select * into c from credito_boleto_cliente_bruto(NEW.cliente, NEW.id);

  if not found or c.sem_limite then
    raise exception 'Crédito: este cliente não tem limite de crédito liberado. Boleto não pode ser usado.';
  end if;
  if c.vencida then
    raise exception 'Crédito: a análise de crédito deste cliente venceu em %. Boleto não pode ser usado até o financeiro renovar a análise. Envie os documentos do cliente de novo (aviso em Meu desempenho).',
      to_char(c.validade, 'DD/MM/YYYY');
  end if;

  if v_valor > c.disponivel then
    -- passa do disponível: o pedido é aceito e espera a decisão do financeiro
    NEW.etapa := 'ANALISE_CREDITO';
    NEW.credito_status := 'em_analise';
    NEW.credito_excede := round(v_valor - greatest(c.disponivel, 0), 2);
    NEW.credito_decidido_em := null; NEW.credito_decidido_por := null; NEW.credito_motivo := null;
    NEW.credito_obs := null; NEW.credito_limite_novo := null; NEW.credito_validade_nova := null;
    NEW.credito_email_em := null;
  elsif NEW.credito_status in ('em_analise', 'negado') then
    -- depois de ajustado, o pedido negado cabe no limite: libera
    NEW.credito_status := null; NEW.credito_excede := null;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_travar_boleto_credito_representante on entregas;
create trigger trg_travar_boleto_credito_representante
before insert or update on entregas
for each row
execute function travar_boleto_credito_representante();

-- 6) rastro e aviso ao escritório quando um pedido entra em análise ---------------------------
create or replace function registrar_envio_analise_credito()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if NEW.credito_status = 'em_analise' then
    if TG_OP = 'UPDATE' then
      if OLD.credito_status is not distinct from 'em_analise' then return NEW; end if;
    end if;
    insert into credito_pedido_eventos (entrega_id, evento, excede, user_email)
    values (NEW.id, 'enviado', NEW.credito_excede, (select email from auth.users where id = auth.uid()));
    insert into notificacoes (tipo, titulo, descricao, link_view, link_id)
    values ('credito_analise', 'Crédito em análise: ' || coalesce(NEW.cliente, '—'),
            'Nº ' || coalesce(NEW.numero_pedido, '—') || ' passa R$ ' || round(coalesce(NEW.credito_excede, 0), 2)::text || ' do disponível',
            'entregas', NEW.id);
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_registrar_envio_analise_credito on entregas;
create trigger trg_registrar_envio_analise_credito
after insert or update on entregas
for each row
execute function registrar_envio_analise_credito();

-- 7) decisão do financeiro -------------------------------------------------------------------------
create or replace function decidir_credito_pedido(
  p_entrega text,
  p_decisao text,
  p_motivo text default null,
  p_obs text default null,
  p_limite_novo numeric default null,
  p_validade_nova date default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e record;
  v_email text := (select email from auth.users where id = auth.uid());
  v_lim_ant numeric;
  v_comprometido numeric;
  v_obs text := nullif(trim(coalesce(p_obs, '')), '');
begin
  if coalesce(current_user_role(), '') <> 'editor' then
    raise exception 'Só quem edita pedidos pode decidir crédito.';
  end if;
  if p_decisao not in ('aprovado', 'majorado', 'negado') then
    raise exception 'Decisão inválida.';
  end if;

  select * into e from entregas where id = p_entrega for update;
  if not found or e.credito_status is distinct from 'em_analise' or e.etapa <> 'ANALISE_CREDITO' or coalesce(e.cancelado, false) then
    raise exception 'Este pedido não está aguardando análise de crédito (talvez outra pessoa já decidiu). Atualize a tela.';
  end if;

  if p_decisao = 'negado' and v_obs is null then
    raise exception 'Explique o motivo para o representante antes de negar.';
  end if;

  if p_decisao = 'majorado' then
    if p_limite_novo is null or p_limite_novo <= 0 or p_validade_nova is null then
      raise exception 'Informe o novo limite e a nova validade.';
    end if;
    if p_validade_nova < (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'A nova validade da análise não pode ser uma data que já passou.';
    end if;
    select b.limite, coalesce(b.em_aberto, 0) + coalesce(b.pedidos_nao_faturados, 0)
      into v_lim_ant, v_comprometido
      from credito_boleto_cliente_bruto(e.cliente, null) b;
    if p_limite_novo < coalesce(v_comprometido, 0) then
      raise exception 'O novo limite (R$ %) ainda não cobre o que o cliente já tem comprometido (R$ %).',
        round(p_limite_novo, 2), round(v_comprometido, 2);
    end if;
    update clientes set limite_credito = p_limite_novo, validade_analise_credito = p_validade_nova where nome = e.cliente;
    insert into credito_analises (cliente, limite, validade, observacao, user_email)
    values (e.cliente, p_limite_novo, p_validade_nova,
            'Majoração para o pedido ' || coalesce(e.numero_pedido, e.id) || coalesce(': ' || v_obs, ''), v_email);
  else
    select limite_credito into v_lim_ant from clientes where nome = e.cliente;
  end if;

  update entregas set
    etapa = case when p_decisao = 'negado' then 'ENTRADA' else 'AUTORIZACAO_GERENCIA' end,
    credito_status = p_decisao,
    credito_decidido_em = now(),
    credito_decidido_por = v_email,
    credito_motivo = case when p_decisao = 'negado' then nullif(trim(coalesce(p_motivo, '')), '') end,
    credito_obs = v_obs,
    credito_limite_novo = case when p_decisao = 'majorado' then p_limite_novo end,
    credito_validade_nova = case when p_decisao = 'majorado' then p_validade_nova end,
    credito_email_em = null
  where id = p_entrega;

  insert into credito_pedido_eventos (entrega_id, evento, excede, limite_anterior, limite_novo, validade_nova, motivo, observacao, user_email)
  values (p_entrega, p_decisao, e.credito_excede, v_lim_ant,
          case when p_decisao = 'majorado' then p_limite_novo end,
          case when p_decisao = 'majorado' then p_validade_nova end,
          case when p_decisao = 'negado' then nullif(trim(coalesce(p_motivo, '')), '') end, v_obs, v_email);
end;
$$;
grant execute on function decidir_credito_pedido(text, text, text, text, numeric, date) to authenticated;

-- 8) Meu desempenho: clientes do representante com análise vencida ou vencendo em 30 dias --------------
create or replace function credito_validades_meus_clientes()
returns table(cliente text, validade date, limite numeric, dias integer, vencida boolean, docs_enviados_em timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.nome,
         c.validade_analise_credito,
         c.limite_credito,
         (c.validade_analise_credito - (now() at time zone 'America/Sao_Paulo')::date)::int,
         c.validade_analise_credito < (now() at time zone 'America/Sao_Paulo')::date,
         (select max(d.created_at) from credito_docs_enviados d
           where d.cliente = c.nome and d.validade_ref is not distinct from c.validade_analise_credito)
  from clientes c
  join clientes_representantes cr on cr.cliente = c.nome and cr.user_id = auth.uid()
  where c.validade_analise_credito is not null
    and c.validade_analise_credito < (now() at time zone 'America/Sao_Paulo')::date + 30
  order by c.validade_analise_credito;
$$;
grant execute on function credito_validades_meus_clientes() to authenticated;

create or replace function credito_marcar_docs_enviados(p_cliente text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_validade date;
  v_nome text := (select coalesce(nome, email) from user_roles where user_id = auth.uid());
begin
  if not exists (select 1 from clientes_representantes cr where cr.cliente = p_cliente and cr.user_id = auth.uid()) then
    raise exception 'Este cliente não é seu.';
  end if;
  select validade_analise_credito into v_validade from clientes where nome = p_cliente;
  insert into credito_docs_enviados (cliente, user_id, validade_ref) values (p_cliente, auth.uid(), v_validade);
  insert into notificacoes (tipo, titulo, descricao, link_view, link_id)
  values ('credito_docs', 'Documentos enviados: ' || p_cliente,
          coalesce(v_nome, 'Representante') || ' avisou que enviou os documentos para renovar a análise de crédito', 'clientes', p_cliente);
end;
$$;
grant execute on function credito_marcar_docs_enviados(text) to authenticated;

commit;

-- CONFERENCIA (rode depois, uma consulta por vez no Supabase) --------------------------------------------
-- a) colunas novas:
--   select column_name from information_schema.columns where table_name = 'entregas' and column_name like 'credito_%' order by 1;
-- b) funções e triggers:
--   select proname from pg_proc where proname in ('decidir_credito_pedido','credito_validades_meus_clientes','credito_marcar_docs_enviados','registrar_envio_analise_credito','travar_boleto_credito_representante');
--   select tgname, tgenabled from pg_trigger where tgname in ('trg_travar_boleto_credito_representante','trg_registrar_envio_analise_credito');
-- c) pedidos em análise agora:
--   select numero_pedido, cliente, credito_excede from entregas where credito_status = 'em_analise';
