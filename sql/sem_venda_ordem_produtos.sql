-- Sem Venda: posição de cada produto dentro de um pedido com 2+ produtos, pra o "Pedido (PDF)" sair na ordem da tela.
-- Aditivo (coluna nula = pedidos antigos, que ficam em ordem aproximada). RODAR ANTES do deploy: a reserva com 2+
-- produtos passa a gravar essa coluna. sv_reservas_lista() devolve "setof sv_reservas", então a coluna nova já vem na leitura.
alter table sv_reservas add column if not exists ordem integer;

-- Conferência (rodar sozinho, depois):
-- select column_name, data_type from information_schema.columns
--  where table_name = 'sv_reservas' and column_name = 'ordem';
