-- Peso e cubagem unitários obrigatórios no cadastro de produto (Varejo e Sem Venda).
-- Rodar ANTES do deploy: o app passa a ler/gravar cubagem_m3 (e peso_kg no Sem Venda).
-- Rode um bloco por vez (o Supabase mostra só o resultado da última consulta).

-- Varejo: produtos.peso_kg já existe (texto); entra só a cubagem em m³.
alter table public.produtos add column if not exists cubagem_m3 numeric(10,4);

-- Sem Venda: as duas colunas são novas.
alter table public.sv_produtos add column if not exists peso_kg numeric(10,3);
alter table public.sv_produtos add column if not exists cubagem_m3 numeric(10,4);

-- Conferência:
-- select column_name, data_type from information_schema.columns
--  where table_schema='public' and table_name in ('produtos','sv_produtos') and column_name in ('peso_kg','cubagem_m3');
