-- Reserva de processo previsto pelo representante (Varejo, portal do representante).
--
-- O representante liberado (user_roles.pode_reservar_processos) reserva PARTE das quantidades de um processo
-- do Estoque Previsto em que ele está vinculado. Depois gera proposta a partir da reserva: a proposta
-- (entregas.previsao_id) consome a reserva. Reserva sem prazo.
--
-- Regras no banco (o navegador só mostra):
--   * só reserva quem tem a permissão e só em processo vinculado a ele (mesma regra de nome da leitura);
--   * reserva não passa do livre (total da medida menos TODAS as reservas do processo);
--   * proposta com previsao_id não passa do saldo reservado dele (trigger em entregas);
--   * "usada" é CALCULADA a partir das propostas (nada a ressincronizar): proposta declinada ou cancelada
--     devolve a quantidade sozinha, e editar a quantidade da proposta ajusta o saldo sozinho;
--   * outros representantes veem só o livre: o portal lê previsoes_do_representante(), que já desconta
--     as reservas alheias. O representante só lê as linhas de reserva dele (RLS);
--   * reservar avisa o escritório (sino, tipo reserva_processo).
--
-- ORDEM: rode este SQL ANTES de publicar o site. Rode o bloco inteiro de uma vez; a conferência no fim
-- mostra o resultado de cada parte (no Supabase só a última consulta aparece: rode as conferências uma a uma).

begin;

alter table user_roles add column if not exists pode_reservar_processos boolean not null default false;
alter table entregas add column if not exists previsao_id text;
create index if not exists idx_entregas_previsao_id on entregas (previsao_id) where previsao_id is not null;

create table if not exists previsoes_reservas (
  id uuid primary key default gen_random_uuid(),
  previsao_id text not null references previsoes(id) on delete cascade,
  representante_id uuid not null,
  representante_nome text,
  codigo text not null,
  quantidade integer not null check (quantidade > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (previsao_id, representante_id, codigo)
);
create index if not exists idx_previsoes_reservas_previsao on previsoes_reservas (previsao_id);

alter table previsoes_reservas enable row level security;
-- leitura: o representante lê só as dele; escritório (não representante) lê todas. Escrever só pelas funções abaixo.
drop policy if exists "le reservas de processo" on previsoes_reservas;
create policy "le reservas de processo" on previsoes_reservas for select
  using (representante_id = auth.uid() or coalesce(current_user_role(), '') <> 'representante');

create or replace function current_user_pode_reservar_processos()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select pode_reservar_processos from user_roles where user_id = auth.uid()), false);
$$;
grant execute on function current_user_pode_reservar_processos() to authenticated;

-- quanto da reserva já foi usado em propostas/pedidos (não conta declinada nem cancelada)
create or replace function reserva_usada(p_previsao text, p_user uuid, p_codigo text, p_exceto text default null)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum((it->>'quantidade')::numeric), 0)
  from entregas e, jsonb_array_elements(coalesce(e.itens, '[]'::jsonb)) as it
  where e.previsao_id = p_previsao
    and e.created_by = p_user
    and coalesce(e.cancelado, false) = false
    and coalesce(e.etapa, '') <> 'DECLINADA'
    and it->>'codigo' = p_codigo
    and (p_exceto is null or e.id <> p_exceto);
$$;

-- soma reservada por OUTROS representantes (usada só para descontar do que cada um enxerga)
create or replace function previsao_reservado_por_outros(p_previsao text, p_codigo text)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(quantidade), 0) from previsoes_reservas
  where previsao_id = p_previsao and codigo = p_codigo and representante_id <> auth.uid();
$$;

-- o que o portal lê no Estoque Previsto: security invoker, então a política de leitura de previsoes
-- (só processos vinculados) continua valendo. Cada medida vem sem o que outros reservaram.
create or replace function previsoes_do_representante()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'numero_processo', p.numero_processo,
      'data_chegada', p.data_chegada,
      'status', p.status,
      'representante', p.representante,
      'itens', coalesce((
        select jsonb_agg(
          case when it ? 'quantidade'
            then jsonb_set(it, '{quantidade}',
                   to_jsonb(greatest(0, coalesce((it->>'quantidade')::numeric, 0) - previsao_reservado_por_outros(p.id, it->>'codigo'))))
            else it end
          order by ord)
        from jsonb_array_elements(coalesce(p.itens, '[]'::jsonb)) with ordinality as t(it, ord)
      ), '[]'::jsonb),
      'reservas', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.id, 'codigo', r.codigo, 'quantidade', r.quantidade,
          'usada', reserva_usada(p.id, r.representante_id, r.codigo)))
        from previsoes_reservas r
        where r.previsao_id = p.id and r.representante_id = auth.uid()
      ), '[]'::jsonb)
    )
    order by p.data_chegada nulls last
  ), '[]'::jsonb)
  from previsoes p;
$$;
grant execute on function previsoes_do_representante() to authenticated;

-- reservar: p_itens = [{"codigo": "...", "quantidade": 100}, ...]; soma ao que já estava reservado
create or replace function reservar_processo(p_previsao_id text, p_itens jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nome text;
  v_prev previsoes%rowtype;
  v_item record;
  v_total numeric;
  v_reservado numeric;
  v_soma integer := 0;
  v_msg text := '';
begin
  if not current_user_pode_reservar_processos() then
    raise exception 'Você não tem permissão para reservar processos.';
  end if;
  select nome into v_nome from user_roles where user_id = auth.uid();

  select * into v_prev from previsoes where id = p_previsao_id for update;
  if not found then raise exception 'Processo não encontrado.'; end if;
  if not (
    trim(lower(coalesce(v_nome, ''))) = trim(lower(coalesce(v_prev.representante, '')))
    or trim(lower(coalesce(v_nome, ''))) in (select trim(lower(x)) from unnest(coalesce(v_prev.representantes, '{}')) as x)
  ) then
    raise exception 'Este processo não está vinculado a você.';
  end if;

  for v_item in
    select it->>'codigo' as codigo, sum((it->>'quantidade')::numeric) as qtd
    from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) as it
    where it->>'codigo' is not null and coalesce((it->>'quantidade')::numeric, 0) > 0
    group by it->>'codigo'
  loop
    select coalesce(sum((i->>'quantidade')::numeric), 0) into v_total
      from jsonb_array_elements(coalesce(v_prev.itens, '[]'::jsonb)) as i where i->>'codigo' = v_item.codigo;
    select coalesce(sum(quantidade), 0) into v_reservado
      from previsoes_reservas where previsao_id = p_previsao_id and codigo = v_item.codigo;
    if v_item.qtd > v_total - v_reservado then
      v_msg := v_msg || case when v_msg = '' then '' else '; ' end
        || coalesce((select medida from produtos where codigo = v_item.codigo), v_item.codigo)
        || ' (livre ' || greatest(v_total - v_reservado, 0) || ', pedido ' || v_item.qtd || ')';
    else
      insert into previsoes_reservas (previsao_id, representante_id, representante_nome, codigo, quantidade)
      values (p_previsao_id, auth.uid(), v_nome, v_item.codigo, v_item.qtd::integer)
      on conflict (previsao_id, representante_id, codigo)
      do update set quantidade = previsoes_reservas.quantidade + excluded.quantidade,
                    representante_nome = excluded.representante_nome, updated_at = now();
      v_soma := v_soma + v_item.qtd::integer;
    end if;
  end loop;

  if v_msg <> '' then raise exception 'Quantidade acima do livre: %', v_msg; end if;
  if v_soma = 0 then raise exception 'Informe a quantidade de pelo menos uma medida.'; end if;

  insert into notificacoes (tipo, titulo, descricao, link_view, link_id)
  values ('reserva_processo', 'Processo reservado: ' || v_prev.numero_processo,
          coalesce(v_nome, 'Representante') || ' reservou ' || v_soma || ' pneus.', 'previsto', p_previsao_id);
end;
$$;
grant execute on function reservar_processo(text, jsonb) to authenticated;

-- cancelar o saldo de UMA linha de reserva (medida): o que já foi usado em proposta fica.
-- Quem pode: o próprio representante dono da reserva, ou o escritório (editor/administrador).
create or replace function cancelar_reserva_processo(p_reserva_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r previsoes_reservas%rowtype;
  v_usada numeric;
begin
  select * into r from previsoes_reservas where id = p_reserva_id for update;
  if not found then raise exception 'Reserva não encontrada (talvez já cancelada).'; end if;
  if not (
    r.representante_id = auth.uid()
    or coalesce(current_user_role(), '') = 'editor'
    or current_user_is_admin()
  ) then
    raise exception 'Você não pode cancelar esta reserva.';
  end if;
  v_usada := reserva_usada(r.previsao_id, r.representante_id, r.codigo);
  if v_usada >= r.quantidade then raise exception 'Todo o saldo desta reserva já foi usado em propostas.'; end if;
  if v_usada = 0 then
    delete from previsoes_reservas where id = r.id;
  else
    update previsoes_reservas set quantidade = v_usada::integer, updated_at = now() where id = r.id;
  end if;

  -- quando é o próprio representante que cancela, avisa o escritório (sino). Cancelamento feito pelo escritório não avisa.
  if r.representante_id = auth.uid() then
    insert into notificacoes (tipo, titulo, descricao, link_view, link_id)
    select 'reserva_processo', 'Reserva cancelada: ' || coalesce(p.numero_processo, r.previsao_id),
           coalesce(r.representante_nome, 'Representante') || ' cancelou ' || (r.quantidade - v_usada::integer)
             || ' pneus da reserva (' || coalesce((select medida from produtos where codigo = r.codigo), r.codigo) || ').',
           'previsto', r.previsao_id
    from (select 1) x left join previsoes p on p.id = r.previsao_id;
  end if;
end;
$$;
grant execute on function cancelar_reserva_processo(uuid) to authenticated;

-- proposta/pedido com previsao_id não passa do saldo reservado (só vale para representante)
create or replace function travar_reserva_proposta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_reservado numeric;
  v_outras numeric;
  v_msg text := '';
begin
  if NEW.previsao_id is null then return NEW; end if;
  if coalesce(NEW.cancelado, false) or NEW.etapa = 'DECLINADA' then return NEW; end if;
  if coalesce(current_user_role(), '') <> 'representante' then return NEW; end if;

  for r in
    select it->>'codigo' as codigo, sum((it->>'quantidade')::numeric) as qtd
    from jsonb_array_elements(coalesce(NEW.itens, '[]'::jsonb)) as it
    where it->>'codigo' is not null and coalesce((it->>'quantidade')::numeric, 0) > 0
    group by it->>'codigo'
  loop
    select coalesce(sum(quantidade), 0) into v_reservado
      from previsoes_reservas
      where previsao_id = NEW.previsao_id and representante_id = NEW.created_by and codigo = r.codigo;
    v_outras := reserva_usada(NEW.previsao_id, NEW.created_by, r.codigo, NEW.id);
    if r.qtd + v_outras > v_reservado then
      v_msg := v_msg || case when v_msg = '' then '' else '; ' end
        || coalesce((select medida from produtos where codigo = r.codigo), r.codigo)
        || ' (pedido ' || r.qtd || ', saldo da reserva ' || greatest(v_reservado - v_outras, 0) || ')';
    end if;
  end loop;

  if v_msg <> '' then raise exception 'Reserva insuficiente: %', v_msg; end if;
  return NEW;
end;
$$;

drop trigger if exists trg_travar_reserva_proposta on entregas;
create trigger trg_travar_reserva_proposta
before insert or update on entregas
for each row
execute function travar_reserva_proposta();

commit;

-- CONFERÊNCIA (rode uma consulta por vez; o Supabase mostra só a última):
-- 1) colunas novas
-- select table_name, column_name from information_schema.columns
--  where (table_name = 'user_roles' and column_name = 'pode_reservar_processos')
--     or (table_name = 'entregas' and column_name = 'previsao_id');
-- 2) funções e trigger instalados
-- select proname from pg_proc where proname in ('reservar_processo','cancelar_reserva_processo','previsoes_do_representante','reserva_usada','previsao_reservado_por_outros','current_user_pode_reservar_processos','travar_reserva_proposta');
-- select tgname, tgenabled from pg_trigger where tgname = 'trg_travar_reserva_proposta';
-- 3) liberar UM representante (troque o e-mail; o nome precisa ser o de Usuários):
-- update user_roles set pode_reservar_processos = true where email = 'EMAIL_DO_REPRESENTANTE';
