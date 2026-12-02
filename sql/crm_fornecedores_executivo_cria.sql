-- Fornecedores do CRM: o executivo também cadastra fornecedor novo.
-- Só o INSERT muda (gestão ou executivo). Editar, excluir e marcar "lista recebida" continuam só da gestão.
-- Aditivo e seguro: só troca uma política. Pode rodar antes ou depois do deploy do site.

drop policy if exists crm_fornecedores_insert on crm_fornecedores;
create policy crm_fornecedores_insert on crm_fornecedores for insert to authenticated
  with check (current_user_crm_papel() in ('gestao', 'executivo') and crm_pode_escrever());

-- conferência: a condição deve citar gestao e executivo
select policyname, cmd, with_check from pg_policies
where tablename = 'crm_fornecedores' and policyname = 'crm_fornecedores_insert';
