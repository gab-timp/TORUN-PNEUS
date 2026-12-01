-- Portal do representante: campo digitado "Condição de parcelamento" (ex.: 20/40/60).
-- Aditivo; RODAR ANTES do deploy (o formulário passa a gravar essa coluna ao salvar o pedido;
-- sem ela, salvar pedido dá erro).
alter table entregas add column if not exists condicao_parcelamento text;

-- Conferência (rodar sozinho, depois):
-- select column_name, data_type from information_schema.columns
--  where table_name = 'entregas' and column_name = 'condicao_parcelamento';
