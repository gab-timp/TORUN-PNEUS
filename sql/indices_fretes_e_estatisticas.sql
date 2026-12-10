-- Corrige o erro 500 (tempo limite de ~8 s) ao carregar movimentos/fretes/vendas/entregas ordenados por data.
-- fretes não tinha índice em data; os demais reafirmam o que indices_plano_capacidade.sql cria (if not exists).
-- Aditivo e seguro. Rode no SQL Editor do Supabase (um bloco por vez, pois ele mostra só a última consulta).

create index if not exists idx_fretes_data on fretes (data);
create index if not exists idx_movimentos_data on movimentos (data);
create index if not exists idx_vendas_data on vendas (data);
create index if not exists idx_entregas_data on entregas (data);

analyze fretes;
analyze movimentos;
analyze vendas;
analyze entregas;

-- Conferência: quantas linhas cada tabela tem (a que tiver mais é a suspeita do tempo limite)
select 'movimentos' t, count(*) from movimentos
union all select 'fretes', count(*) from fretes
union all select 'vendas', count(*) from vendas
union all select 'entregas', count(*) from entregas;
