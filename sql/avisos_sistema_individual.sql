-- Aviso individual: o administrador manda um aviso para UMA pessoa (botão de aviso no painel "Quem está online").
-- O aviso individual é uma linha de avisos_sistema com destinatario_id preenchido.
--
-- Mudanças:
--   1) avisos_sistema ganha destinatario_id (quem recebe) e destinatario_nome (só pra aparecer no histórico);
--   2) a leitura passa a ser restrita: aviso geral (sem destinatário) todo mundo lê; aviso individual só o
--      destinatário e os administradores. O tempo real respeita essa regra, então a mensagem não chega a ninguém mais.
--
-- Rode DEPOIS de sql/avisos_sistema.sql, ANTES do deploy do código. Pode rodar mais de uma vez.
-- Rode o script INTEIRO no SQL Editor do Supabase (ele mostra só o resultado da última consulta).

alter table public.avisos_sistema add column if not exists destinatario_id uuid;
alter table public.avisos_sistema add column if not exists destinatario_nome text;

drop policy if exists "avisos_sistema le" on public.avisos_sistema;
create policy "avisos_sistema le" on public.avisos_sistema
  for select to authenticated
  using (destinatario_id is null or destinatario_id = auth.uid() or current_user_is_admin());

-- conferência: as duas colunas novas têm que aparecer, e a policy de leitura também
select 'coluna' as tipo, column_name as nome
from information_schema.columns
where table_schema = 'public' and table_name = 'avisos_sistema' and column_name in ('destinatario_id', 'destinatario_nome')
union all
select 'policy', policyname
from pg_policies
where schemaname = 'public' and tablename = 'avisos_sistema' and cmd = 'SELECT'
order by 1, 2;
