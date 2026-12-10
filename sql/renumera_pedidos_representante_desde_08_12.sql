-- Renumera os pedidos dos representantes criados desde terça 08/12/2026 para AAAA-NN (2026-01, 2026-02...),
-- na ordem de criação. Pedidos CANCELADOS (os 2 testes da Gabrielly) ficam como estão e não gastam número.
-- Pedidos até 07/12 NÃO são mexidos.
--
-- ORDEM: 1) rodar numeracao_pedidos_representante_aaaa_nn.sql (cria a tabela do contador)
--        2) BLOCO A (só leitura, confere o de-para)
--        3) BLOCO B (aplica, numa transação)
-- Rode UM bloco por vez (o Supabase mostra só a última consulta).

-- ============================================================
-- BLOCO A: preview do de-para (não altera nada)
-- ============================================================
select row_number() over (order by e.created_at, e.id) as seq,
       e.numero_pedido as numero_atual,
       extract(year from (e.created_at at time zone 'America/Sao_Paulo'))::int::text
         || '-' || lpad((row_number() over (order by e.created_at, e.id))::text, 2, '0') as numero_novo,
       e.vendedor, e.cliente, e.etapa,
       (select count(*) from movimentos m where m.entrega_id = e.id) as movimentos_ligados,
       (select count(*) from vendas v
          where v.numero_pedido = e.numero_pedido and v.cliente = e.cliente
            and v.data >= date '2026-12-08') as vendas_ligadas
from entregas e
where e.origem = 'representante'
  and e.created_at >= timestamptz '2026-12-08 00:00:00-03'
  and coalesce(e.cancelado, false) = false
order by e.created_at, e.id;

-- ============================================================
-- BLOCO B: aplica (rode o bloco inteiro, de BEGIN até o SELECT final)
-- ============================================================
begin;

-- troca de número não pode disparar baixa/estorno de estoque nem avisos (lição da migração de códigos)
set local session_replication_role = replica;

create temp table mapa_numeros on commit drop as
select e.id as entrega_id,
       e.numero_pedido as antigo,
       e.cliente,
       '2026-' || lpad((row_number() over (order by e.created_at, e.id))::text, 2, '0') as novo
from entregas e
where e.origem = 'representante'
  and e.created_at >= timestamptz '2026-12-08 00:00:00-03'
  and coalesce(e.cancelado, false) = false;

-- vendas primeiro (o casamento usa o número antigo da entrega)
update vendas v
   set numero_pedido = m.novo
  from mapa_numeros m
 where v.numero_pedido = m.antigo
   and v.cliente = m.cliente
   and v.data >= date '2026-12-08';

update movimentos mv
   set pedido = m.novo
  from mapa_numeros m
 where mv.entrega_id = m.entrega_id;

update entregas e
   set numero_pedido = m.novo
  from mapa_numeros m
 where e.id = m.entrega_id;

-- o próximo pedido novo continua depois do último renumerado
insert into numeracao_pedidos_representante as t (ano, ultimo_numero)
select 2026, count(*) from mapa_numeros
on conflict (ano) do update set ultimo_numero = excluded.ultimo_numero;

commit;

-- conferência final: deve mostrar 2026-01 ... 2026-06 e o contador em 6
select e.numero_pedido, e.vendedor, e.cliente, e.etapa,
       (select ultimo_numero from numeracao_pedidos_representante where ano = 2026) as contador_2026
from entregas e
where e.origem = 'representante' and e.created_at >= timestamptz '2026-12-08 00:00:00-03'
order by e.created_at, e.id;
