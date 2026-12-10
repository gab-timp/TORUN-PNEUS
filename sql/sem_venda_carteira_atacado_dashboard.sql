-- SEM VENDA: Dashboard "Faturamento por executivo" e "por cliente".
-- O executivo de cada cliente é o dono da carteira do ATACADO no CRM (crm_carteira.sistema = 'atacado').
-- A tabela crm_carteira só é lida direto por gestão/financeiro/executivo; esta função devolve a carteira do Atacado
-- para quem tem acesso ao Sem Venda, respeitando a regra de cada um (current_user_sv_ve_cliente: o executivo só vê os clientes dele).
-- Aditivo: dá pra rodar antes do deploy. Sem ele a tela tenta ler a tabela direto (funciona só para quem já tem acesso à carteira).
-- Rode o script INTEIRO no SQL Editor do Supabase.

create or replace function sv_carteira_atacado()
returns table (cliente text, executivo_user_id uuid, executivo_nome text)
language sql
stable
security definer
set search_path = public
as $$
  select c.cliente, c.executivo_user_id, c.executivo_nome
  from crm_carteira c
  where c.sistema = 'atacado'
    and current_user_pode_acessar_sem_venda()
    and current_user_sv_ve_cliente(c.cliente);
$$;
revoke all on function sv_carteira_atacado() from public;
grant execute on function sv_carteira_atacado() to authenticated;

notify pgrst, 'reload schema';

-- Confere (deve voltar true):
select exists (select 1 from pg_proc where proname = 'sv_carteira_atacado') as funcao_criada;
