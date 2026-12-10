-- Registra quem cadastrou cada produto do Varejo.
-- O próprio banco preenche com o usuário logado (auth.uid()), então o app não precisa
-- mandar o campo e não há ordem obrigatória entre este SQL e o deploy.
-- Produtos já existentes ficam com created_by nulo (autor desconhecido).

alter table produtos add column if not exists created_by uuid default auth.uid();
