-- VÍNCULO CLIENTE <-> REPRESENTANTE (decidido com o usuario em 09/12/2026).
--
-- Até hoje "cliente do representante" era deduzido do histórico (venda ou pedido com o nome dele).
-- Agora existe um vínculo de verdade: tabela clientes_representantes. A tela de Clientes do portal e a
-- trava de crédito (quem vê os números do limite) passam a olhar só esse vínculo.
--
--   * Um cliente pode ter mais de um representante (várias linhas).
--   * Pré-cadastro: quando o escritório APROVA, o cliente nasce vinculado a quem fez o pré-cadastro
--     (feito pelo site, função vincular_cliente_representante abaixo).
--   * Os clientes que já têm venda ou pedido de um representante são vinculados pelo BLOCO 3 (rode por último).
--
-- RODE EM BLOCOS, UM POR VEZ (o Supabase só mostra o resultado da última consulta). Ordem: 1, 2, 3, 4.
-- Rode ANTES de publicar o site e ANTES de rodar de novo credito_boleto_pedido_representante.sql.
-- Nenhum bloco faz UPDATE/DELETE em tabela existente, então nenhuma trigger de dados dispara.

-- ============================== BLOCO 1: tabela, regras de acesso e função ==============================
begin;

create table if not exists clientes_representantes (
  cliente    text not null references clientes(nome) on update cascade on delete cascade,
  user_id    uuid not null,
  origem     text not null default 'manual' check (origem in ('historico', 'pre_cadastro', 'manual')),
  created_at timestamptz not null default now(),
  primary key (cliente, user_id)
);
create index if not exists idx_clientes_representantes_user on clientes_representantes (user_id);

alter table clientes_representantes enable row level security;

-- representante só enxerga as próprias linhas; escritório enxerga todas
drop policy if exists "ver vinculos" on clientes_representantes;
create policy "ver vinculos" on clientes_representantes for select
  using (coalesce(current_user_role(), '') <> 'representante' or user_id = auth.uid());

-- só o escritório (editor) cria ou desfaz vínculo
drop policy if exists "editor cria vinculo" on clientes_representantes;
create policy "editor cria vinculo" on clientes_representantes for insert
  with check (current_user_role() = 'editor');
drop policy if exists "editor desfaz vinculo" on clientes_representantes;
create policy "editor desfaz vinculo" on clientes_representantes for delete
  using (current_user_role() = 'editor');

-- usada pelo site ao aprovar um pré-cadastro: vincula o cliente novo a quem fez o pré-cadastro.
-- Só vincula quem é representante (ou tem o portal liberado); qualquer outro usuário é ignorado.
create or replace function vincular_cliente_representante(p_cliente text, p_user_id uuid, p_origem text default 'pre_cadastro')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_user_role() is distinct from 'editor' then
    raise exception 'Só o escritório pode vincular cliente a representante.';
  end if;
  if p_user_id is null or not exists (
    select 1 from user_roles ur
    where ur.user_id = p_user_id and (ur.role = 'representante' or ur.pode_acessar_portal_representante)
  ) then
    return false;
  end if;
  insert into clientes_representantes (cliente, user_id, origem)
  values (p_cliente, p_user_id, case when p_origem in ('historico', 'pre_cadastro', 'manual') then p_origem else 'manual' end)
  on conflict do nothing;
  return true;
end;
$$;
grant execute on function vincular_cliente_representante(text, uuid, text) to authenticated;

-- clientes que já têm venda ou pedido de um representante (só para o backfill; ninguém de fora chama).
-- Representante = papel 'representante' ou portal liberado. Casa pelo nome (user_roles.nome = vendedor),
-- também nas vendas em que ele é sub-representante. Só vale o NOME no campo vendedor: pedido apenas criado
-- pelo login da pessoa (created_by) não vincula (decidido em 09/12/2026). Pedido cancelado não conta.
-- Apelidos: outros nomes com que o representante aparece no campo vendedor (ex.: o login se chamava "Fran" e as
-- vendas antigas estão como "FRANCIANE"). Só as funções leem esta tabela (RLS ligado, sem política de acesso).
create table if not exists representantes_apelidos (
  user_id uuid not null,
  apelido text not null,
  primary key (user_id, apelido)
);
alter table representantes_apelidos enable row level security;

create or replace function clientes_representantes_historico()
returns table(cliente text, user_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  with reps as (
    select ur.user_id, lower(trim(both from ur.nome)) as nome
    from user_roles ur
    where ur.role = 'representante' or ur.pode_acessar_portal_representante
    union
    select ra.user_id, lower(trim(both from ra.apelido))
    from representantes_apelidos ra
    join user_roles ur on ur.user_id = ra.user_id
    where ur.role = 'representante' or ur.pode_acessar_portal_representante
  ),
  achados as (
    select v.cliente, r.user_id
    from vendas v join reps r on r.nome = lower(trim(both from v.vendedor))
    union
    select v.cliente, r.user_id
    from vendas v
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(v.sub_representantes) = 'array' then v.sub_representantes else '[]'::jsonb end
    ) s
    join reps r on r.nome = lower(trim(both from s->>'nome'))
    union
    select e.cliente, r.user_id
    from entregas e join reps r on r.nome = lower(trim(both from e.vendedor))
    where not coalesce(e.cancelado, false)
  )
  select a.cliente, a.user_id
  from achados a
  join clientes c on c.nome = a.cliente
  where a.cliente is not null;
$$;
revoke all on function clientes_representantes_historico() from public, anon, authenticated;

commit;

-- conferência do bloco 1 (rode sozinha):
--   select tablename, rowsecurity from pg_tables where tablename = 'clientes_representantes';

-- ============================== BLOCO 1b: apelido da FRANCIANE ("Fran") ==============================
-- O login do varejo@ se chamava "Fran" (vendas e pedidos lançados nessa época ficaram com vendedor "Fran").
--   insert into representantes_apelidos (user_id, apelido)
--   select user_id, 'Fran' from user_roles where email = 'varejo@timptrade.com.br'
--   on conflict do nothing;

-- ============================== BLOCO 2: PRÉVIA do vínculo pelo histórico (só consulta) ==============================
-- Quantos clientes cada representante ganharia. Rode sozinha e confira os números antes do bloco 3:
--
--   select ur.nome as representante, count(*) as clientes
--   from clientes_representantes_historico() h
--   join user_roles ur on ur.user_id = h.user_id
--   group by ur.nome
--   order by clientes desc;
--
-- Nomes de vendedor que NÃO batem com nenhum login de representante (esses não serão vinculados):
--   select x.vendedor, count(*) as linhas
--   from (select vendedor from vendas union all select vendedor from entregas) x
--   where coalesce(trim(x.vendedor), '') <> ''
--     and not exists (select 1 from user_roles ur
--                     where (ur.role = 'representante' or ur.pode_acessar_portal_representante)
--                       and lower(trim(both from ur.nome)) = lower(trim(both from x.vendedor)))
--   group by x.vendedor
--   order by linhas desc;

-- ============================== BLOCO 3: vincular pelo histórico ==============================
-- Só insere em clientes_representantes (tabela nova). Quem já está vinculado é ignorado, então pode rodar de novo.
--
--   insert into clientes_representantes (cliente, user_id, origem)
--   select h.cliente, h.user_id, 'historico'
--   from clientes_representantes_historico() h
--   on conflict do nothing;

-- ============================== BLOCO 3b: limpar vínculos que a regra nova não gera ==============================
-- Só se o bloco 3 JÁ rodou com a regra antiga (que também contava pedido criado pelo login). Rode DEPOIS de
-- recriar a função (bloco 1). Mexe só em linhas de origem 'historico'; pré-cadastro e manual nunca são tocados.
-- Prévia (só consulta, rode antes e confira os números):
--   select ur.nome as representante, count(*) as vinculos_que_saem
--   from clientes_representantes cr
--   join user_roles ur on ur.user_id = cr.user_id
--   where cr.origem = 'historico'
--     and not exists (select 1 from clientes_representantes_historico() h where h.cliente = cr.cliente and h.user_id = cr.user_id)
--   group by ur.nome;
-- Remoção (só depois de conferir a prévia):
--   delete from clientes_representantes cr
--   where cr.origem = 'historico'
--     and not exists (select 1 from clientes_representantes_historico() h where h.cliente = cr.cliente and h.user_id = cr.user_id);

-- ============================== BLOCO 4: conferência ==============================
--   select ur.nome as representante, count(*) as clientes
--   from clientes_representantes cr
--   join user_roles ur on ur.user_id = cr.user_id
--   group by ur.nome
--   order by clientes desc;
