-- Diagnóstico da numeração dos pedidos dos representantes (só leitura).
-- Rode UM bloco por vez: o Supabase mostra só o resultado da última consulta.

-- BLOCO 1: definição VIVA da função que gera o número hoje
select pg_get_functiondef(p.oid) as definicao
from pg_proc p
where p.proname = 'proximo_numero_pedido_representante';

-- BLOCO 2: pedidos lançados pelos representantes desde terça 08/12/2026 (horário de Brasília)
select id, numero_pedido, vendedor, cliente, etapa, cancelado,
       (created_at at time zone 'America/Sao_Paulo') as criado_em_brasilia
from entregas
where origem = 'representante'
  and created_at >= timestamptz '2026-12-08 00:00:00-03'
order by created_at, id;

-- BLOCO 3: quantas linhas de outras tabelas apontam para esses números
-- (vendas, movimentos, fretes etc. guardam o número em texto, sem FK)
select 'vendas' as tabela, count(*) as linhas
from vendas v
where v.numero_pedido in (
  select e.numero_pedido from entregas e
  where e.origem = 'representante' and e.created_at >= timestamptz '2026-12-08 00:00:00-03'
);

-- BLOCO 5: todas as colunas do banco que guardam número de pedido (para a renumeração acertar tudo)
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and (column_name in ('numero_pedido', 'pedido', 'referencia_pedido')
       or column_name ilike '%numero_pedido%')
order by table_name, column_name;

-- BLOCO 4: há gatilhos/regras em entregas que dependem do formato do número?
select tgname, pg_get_triggerdef(oid) as def
from pg_trigger
where tgrelid = 'entregas'::regclass and not tgisinternal;
