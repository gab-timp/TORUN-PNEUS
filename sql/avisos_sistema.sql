-- Aviso geral do sistema: o administrador publica (Administração > Aviso geral) e o aviso aparece, na hora, no canto
-- inferior esquerdo de quem está com o sistema aberto e faz parte dos grupos escolhidos.
--
--   avisos_sistema          = o aviso (título, lista de novidades, tipo, grupos, pedir recarga, validade, retirado)
--   avisos_sistema_leituras = quem recebeu e quem fechou (a Administração mostra "N receberam · N fecharam")
--
-- Quem lê: qualquer pessoa logada lê os avisos (o filtro por grupo é feito na tela). Quem escreve: só administrador.
-- Cada pessoa grava apenas a PRÓPRIA linha em avisos_sistema_leituras.
--
-- Depende de current_user_is_admin() (sql/user_roles_admin_settings.sql).
-- Rode o script INTEIRO no SQL Editor do Supabase, ANTES do deploy do código. Pode rodar mais de uma vez.
-- O Supabase mostra só o resultado da última consulta: a conferência fica no fim.

-- 1) Avisos
create table if not exists public.avisos_sistema (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  itens text[] not null default '{}',                      -- a lista de novidades (uma por linha)
  tipo text not null default 'atualizacao'
    check (tipo in ('informativo', 'atualizacao', 'urgente')),
  publico text[] not null default '{todos}',               -- todos | executivos | gestores | administradores | representantes | varejo
  pedir_recarga boolean not null default false,            -- mostra o botão "Recarregar agora"
  validade_min integer check (validade_min is null or validade_min > 0), -- some sozinho depois disso; nulo = só quando a pessoa fechar
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  retirado_em timestamptz                                  -- preenchido = o administrador retirou o aviso
);
create index if not exists idx_avisos_sistema_created_at on public.avisos_sistema (created_at desc);

alter table public.avisos_sistema enable row level security;

drop policy if exists "avisos_sistema le" on public.avisos_sistema;
create policy "avisos_sistema le" on public.avisos_sistema
  for select to authenticated using (true);

drop policy if exists "avisos_sistema admin publica" on public.avisos_sistema;
create policy "avisos_sistema admin publica" on public.avisos_sistema
  for insert to authenticated with check (current_user_is_admin());

drop policy if exists "avisos_sistema admin retira" on public.avisos_sistema;
create policy "avisos_sistema admin retira" on public.avisos_sistema
  for update to authenticated using (current_user_is_admin()) with check (current_user_is_admin());
-- sem policy de delete: um aviso nunca some, só é "retirado" (fica no histórico)

-- 2) Quem recebeu / quem fechou
create table if not exists public.avisos_sistema_leituras (
  aviso_id uuid not null references public.avisos_sistema (id) on delete cascade,
  user_id uuid not null default auth.uid(),
  recebido_em timestamptz not null default now(),
  fechado_em timestamptz,
  primary key (aviso_id, user_id)
);

alter table public.avisos_sistema_leituras enable row level security;

drop policy if exists "avisos_leituras le" on public.avisos_sistema_leituras;
create policy "avisos_leituras le" on public.avisos_sistema_leituras
  for select to authenticated using (user_id = auth.uid() or current_user_is_admin());

drop policy if exists "avisos_leituras recebe" on public.avisos_sistema_leituras;
create policy "avisos_leituras recebe" on public.avisos_sistema_leituras
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "avisos_leituras fecha" on public.avisos_sistema_leituras;
create policy "avisos_leituras fecha" on public.avisos_sistema_leituras
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 3) Tempo real: o aviso novo (e o "retirar") chega sem recarregar a página
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'avisos_sistema') then
    alter publication supabase_realtime add table public.avisos_sistema;
  end if;
end $$;

-- conferência: tem que mostrar a tabela avisos_sistema, com realtime ligado e RLS ativa
select c.relname as tabela,
       c.relrowsecurity as rls_ativa,
       exists (select 1 from pg_publication_tables p where p.pubname = 'supabase_realtime' and p.schemaname = 'public' and p.tablename = c.relname) as realtime
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
where c.relname in ('avisos_sistema', 'avisos_sistema_leituras')
order by c.relname;
