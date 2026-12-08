-- PERMISSÃO "TRANSFERIR ESTOQUE" (Usuários e acessos > Avançado).
--
-- Antes, qualquer editor com acesso ao Sem Venda podia transferir estoque entre Varejo e Sem Venda. Agora só quem o
-- administrador liberar (chave "Transferir estoque") e o próprio administrador. Nasce DESLIGADA para todo mundo.
-- Vale no banco: a função transferir_estoque recusa quem não tem a permissão. Desfazer continua só com administrador.
--
-- Pré-requisito: sql/transferir_estoque_varejo_sem_venda.sql já rodado (este script só troca a função de transferir).
-- ORDEM: rode ANTES de publicar o site novo (a tela lê a coluna nova). Pode rodar de novo. Rode o script INTEIRO.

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

revoke all on function transferir_estoque(text, jsonb, text) from public, anon;
grant execute on function transferir_estoque(text, jsonb, text) to authenticated;
notify pgrst, 'reload schema';

-- confere: a coluna existe com padrão false, e quem tem a permissão hoje (deve ser só administrador, por is_admin)
select column_name, column_default, is_nullable from information_schema.columns where table_name = 'user_roles' and column_name = 'pode_transferir_estoque';
select count(*) filter (where pode_transferir_estoque) as com_a_chave_ligada, count(*) as usuarios from user_roles;
