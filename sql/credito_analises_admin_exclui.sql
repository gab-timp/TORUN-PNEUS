-- Administrador pode excluir um cliente mesmo que ele tenha análises de crédito registradas (pedido de 10/12/2026).
-- A tela apaga as análises do cliente e em seguida o cliente. credito_analises só tinha policy de leitura e de inserção,
-- então o apagar do administrador precisa desta policy. Não muda nada para os outros usuários. Pode rodar de novo.

drop policy if exists "exclusao admin" on credito_analises;
create policy "exclusao admin" on credito_analises
  for delete to authenticated
  using (exists (select 1 from user_roles r where r.user_id = auth.uid() and r.is_admin));

-- conferência:
--   select policyname, cmd from pg_policies where tablename = 'credito_analises';
