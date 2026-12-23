-- SOLICITAÇÃO DE ANÁLISE DE CRÉDITO DO CLIENTE (23/12/2026, mockup "Análise de crédito no boleto")
--
-- O representante escolhe BOLETO para um cliente sem limite (ou com análise vencida) e manda os documentos.
-- O financeiro vê o cliente destacado em Limite de Crédito, abre os documentos e libera o limite ou nega com motivo.
--   * Liberar = gravar limite em clientes (qualquer caminho: janela da análise, formulário, edição, majoração):
--     a trigger abaixo marca a solicitação mais recente como aprovada.
--   * A trava de boleto (sql/credito_analise_pedido.sql) NÃO muda: sem limite o pedido continua barrado,
--     e a proposta só vira pedido quando o limite existir.
--
-- Pode rodar de novo à vontade. Não faz UPDATE em linhas existentes. RODE ANTES de publicar o site
-- (sem ele o site continua funcionando como antes, só sem o botão de enviar para análise).

begin;

create table if not exists credito_solicitacoes (
  id uuid primary key default gen_random_uuid(),
  cliente text not null references clientes(nome) on update cascade on delete cascade,
  user_id uuid not null default auth.uid(),
  solicitante text,
  tipo_pessoa text not null check (tipo_pessoa in ('PJ', 'PF')),
  documentos jsonb not null default '[]'::jsonb,
  observacao text,
  status text not null default 'em_analise' check (status in ('em_analise', 'aprovada', 'negada')),
  motivo text,
  created_at timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por text
);
-- um cliente só tem uma solicitação aberta por vez
create unique index if not exists idx_credito_solicitacoes_aberta on credito_solicitacoes (cliente) where status = 'em_analise';
create index if not exists idx_credito_solicitacoes_cliente on credito_solicitacoes (cliente, created_at desc);

alter table credito_solicitacoes enable row level security;
drop policy if exists "escritorio ou dono le" on credito_solicitacoes;
create policy "escritorio ou dono le" on credito_solicitacoes for select to authenticated
  using (coalesce(current_user_role(), '') <> 'representante' or user_id = auth.uid());
-- sem policy de escrita: só as funções abaixo gravam

-- envio pelo representante --------------------------------------------------------------------
create or replace function credito_solicitar_analise(p_cliente text, p_tipo text, p_documentos jsonb, p_obs text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_nome text := (select coalesce(nome, email) from user_roles where user_id = auth.uid());
  v_exigidos int := case p_tipo when 'PJ' then 6 when 'PF' then 4 end;
begin
  if coalesce(current_user_role(), '') not in ('representante', 'editor') then
    raise exception 'Sem permissão para enviar cliente para análise.';
  end if;
  if v_exigidos is null then raise exception 'Escolha pessoa jurídica ou física.'; end if;
  if not exists (select 1 from clientes where nome = p_cliente) then
    raise exception 'Cliente não encontrado no cadastro.';
  end if;
  if exists (select 1 from credito_solicitacoes where cliente = p_cliente and status = 'em_analise') then
    raise exception 'Este cliente já está em análise de crédito.';
  end if;
  -- todos os documentos da lista (itens 0..n-1), cada arquivo na pasta de quem está enviando
  if (select count(distinct (d->>'item')::int) from jsonb_array_elements(coalesce(p_documentos, '[]'::jsonb)) d
        where (d->>'item')::int between 0 and v_exigidos - 1
          and d->>'path' like auth.uid()::text || '/%') < v_exigidos then
    raise exception 'Anexe todos os documentos obrigatórios.';
  end if;

  insert into credito_solicitacoes (cliente, solicitante, tipo_pessoa, documentos, observacao)
  values (p_cliente, v_nome, p_tipo, p_documentos, nullif(trim(coalesce(p_obs, '')), ''));

  insert into notificacoes (tipo, titulo, descricao, link_view, link_id)
  values ('credito_docs', 'Análise de crédito solicitada: ' || p_cliente,
          coalesce(v_nome, 'Representante') || ' enviou os documentos', 'limitecredito', p_cliente);
end;
$$;
grant execute on function credito_solicitar_analise(text, text, jsonb, text) to authenticated;

-- situação (a mais recente de cada cliente). O representante vê o andamento; o motivo só se o envio for dele.
create or replace function credito_solicitacao_situacao(p_clientes text[])
returns table(cliente text, status text, motivo text, created_at timestamptz, decidido_em timestamptz)
language sql stable security definer set search_path = public
as $$
  select distinct on (s.cliente) s.cliente, s.status,
         case when coalesce(current_user_role(), '') <> 'representante' or s.user_id = auth.uid() then s.motivo end,
         s.created_at, s.decidido_em
  from credito_solicitacoes s
  where s.cliente = any(p_clientes) and coalesce(current_user_role(), '') in ('representante', 'editor', 'viewer')
  order by s.cliente, s.created_at desc;
$$;
grant execute on function credito_solicitacao_situacao(text[]) to authenticated;

-- negar (só quem edita) ------------------------------------------------------------------------
create or replace function credito_negar_solicitacao(p_id uuid, p_motivo text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(current_user_role(), '') <> 'editor' then raise exception 'Só quem edita pode negar crédito.'; end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Explique o motivo antes de negar.'; end if;
  update credito_solicitacoes
     set status = 'negada', motivo = trim(p_motivo), decidido_em = now(),
         decidido_por = (select email from auth.users where id = auth.uid())
   where id = p_id and status = 'em_analise';
  if not found then raise exception 'Esta solicitação já foi decidida. Atualize a tela.'; end if;
end;
$$;
grant execute on function credito_negar_solicitacao(uuid, text) to authenticated;

-- limite gravado no cliente = a solicitação mais recente (aberta ou negada) fica aprovada ------------------------------------------------
create or replace function credito_aprovar_solicitacao_por_limite()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(NEW.limite_credito, 0) > 0
     and (NEW.validade_analise_credito is null or NEW.validade_analise_credito >= (now() at time zone 'America/Sao_Paulo')::date) then
    update credito_solicitacoes
       set status = 'aprovada', decidido_em = now(),
           decidido_por = (select email from auth.users where id = auth.uid())
     where status <> 'aprovada'
       and id = (select id from credito_solicitacoes where cliente = NEW.nome order by created_at desc limit 1);
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_credito_aprovar_solicitacao on clientes;
create trigger trg_credito_aprovar_solicitacao
after update of limite_credito, validade_analise_credito on clientes
for each row execute function credito_aprovar_solicitacao_por_limite();

-- documentos: bucket privado -----------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('credito-docs', 'credito-docs', false)
on conflict (id) do nothing;

drop policy if exists "credito docs envia na propria pasta" on storage.objects;
create policy "credito docs envia na propria pasta" on storage.objects for insert to authenticated
  with check (bucket_id = 'credito-docs' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "credito docs le" on storage.objects;
create policy "credito docs le" on storage.objects for select to authenticated
  using (bucket_id = 'credito-docs' and (coalesce(current_user_role(), '') <> 'representante' or (storage.foldername(name))[1] = auth.uid()::text));

-- só para desfazer um envio que falhou no meio
drop policy if exists "credito docs apaga o proprio" on storage.objects;
create policy "credito docs apaga o proprio" on storage.objects for delete to authenticated
  using (bucket_id = 'credito-docs' and (storage.foldername(name))[1] = auth.uid()::text);

commit;

-- CONFERÊNCIA (uma consulta só):
select
  (select count(*) from information_schema.tables where table_name = 'credito_solicitacoes') as tabela,
  (select count(*) from storage.buckets where id = 'credito-docs') as bucket,
  (select count(*) from pg_proc where proname in ('credito_solicitar_analise', 'credito_solicitacao_situacao', 'credito_negar_solicitacao')) as funcoes,
  (select count(*) from pg_trigger where tgname = 'trg_credito_aprovar_solicitacao') as trigger_limite,
  (select count(*) from pg_policies where schemaname = 'storage' and policyname like 'credito docs%') as politicas_arquivos;
