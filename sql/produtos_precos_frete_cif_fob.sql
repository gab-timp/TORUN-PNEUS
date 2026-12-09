-- produtos_precos ganha uma 4ª dimensão: frete (CIF ou FOB), além de região,
-- tipo de cliente e condição de pagamento. Todos os preços que já existem viram CIF
-- (decisão de 09/12/2026); a tabela FOB começa vazia pra o escritório preencher.
--
-- ⚠️ ORDEM: rode este script ANTES de publicar o app.js / pedido-representante.js novos.
-- O site novo lê e grava a coluna "frete"; sem ela, o carregamento dos preços falha.
-- (O site ANTIGO continua funcionando depois do script: a coluna tem default 'CIF',
-- mas "Editar preços" no site antigo daria erro na trava nova -- então publique logo.)
--
-- Rode no SQL Editor do Supabase. Um bloco por vez, se o editor mostrar só a última consulta.

alter table produtos_precos add column if not exists frete text not null default 'CIF';

alter table produtos_precos drop constraint if exists produtos_precos_frete_check;
alter table produtos_precos add constraint produtos_precos_frete_check check (frete in ('CIF', 'FOB'));

-- Trava de duplicidade: agora com 5 colunas (a antiga tinha 4 e impediria o mesmo preço em CIF e FOB).
alter table produtos_precos drop constraint if exists produtos_precos_codigo_regiao_tipo_condicao_key;
alter table produtos_precos drop constraint if exists produtos_precos_codigo_regiao_tipo_condicao_frete_key;
alter table produtos_precos add constraint produtos_precos_codigo_regiao_tipo_condicao_frete_key
  unique (codigo, regiao, tipo_cliente, condicao_pagamento, frete);

-- Conferência 1: deve aparecer só a trava nova, com 5 colunas.
select conname, pg_get_constraintdef(oid) from pg_constraint
  where conrelid = 'produtos_precos'::regclass and contype = 'u';

-- Conferência 2: todas as linhas atuais em CIF, nenhuma em FOB.
select frete, count(*) from produtos_precos group by frete order by frete;
