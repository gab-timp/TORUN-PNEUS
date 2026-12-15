-- PRÉVIA (só lê, não altera nada): passar os dados já cadastrados para MAIÚSCULO.
-- O site agora digita em maiúsculo sozinho (site/maiusculo-padrao.js); isto aqui mostra o que ainda está em minúsculo
-- no banco ANTES de converter. Nenhum UPDATE roda neste arquivo.
--
-- Por que prévia primeiro: o nome do cliente (clientes.nome) e o código do produto são CHAVES que outras tabelas
-- usam (vendas, entregas, crédito, CRM, movimentos...), com "on update cascade". Mudar a chave dispara a atualização
-- das tabelas filhas, e uma atualização em entregas já disparou baixa automática de estoque duplicada uma vez
-- (migração de 2026). Então: primeiro ver o tamanho, as colisões e as triggers; depois eu escrevo o UPDATE seguro.
--
-- Rode UM BLOCO POR VEZ no SQL Editor do Supabase (ele só mostra o resultado da última consulta)
-- e me mande o resultado de cada um.

-- =====================================================================================================
-- BLOCO 1 — quantas linhas mudariam, por tabela e coluna (texto de cadastro, sem e-mail/senha/observação/etc.)
-- =====================================================================================================
select c.table_name, c.column_name,
       (xpath('/row/n/text()', query_to_xml(
          format('select count(*) as n from %I.%I where %I is distinct from upper(%I)', c.table_schema, c.table_name, c.column_name, c.column_name),
          false, true, '')))[1]::text::int as linhas_a_mudar
from information_schema.columns c
join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
where c.table_schema = 'public'
  and c.data_type in ('text', 'character varying')
  and c.column_name !~* '(email|senha|obs|nota|motivo|mensagem|coment|descri|url|link|path|token|(^|_)id$|^id|status|etapa|tipo|forma|role|papel|created_by|updated_by|enviado|usuario|user|chave|key|arquivo|foto|avatar|tema|rastreio|anexo|situacao|sistema|categoria|regiao|frete|condicao)'
order by 3 desc, 1, 2;

-- =====================================================================================================
-- BLOCO 2 — colisões: nomes de clientes que viram IGUAIS depois de maiúsculo (o UPDATE falharia nesses)
-- =====================================================================================================
select upper(nome) as nome_maiusculo, count(*) as quantos, array_agg(nome order by nome) as como_estao
from clientes
group by upper(nome)
having count(*) > 1;

-- =====================================================================================================
-- BLOCO 3 — colisões de código de produto (varejo) e do Sem Venda
-- =====================================================================================================
select 'produtos' as tabela, upper(codigo) as codigo_maiusculo, count(*) as quantos, array_agg(codigo order by codigo) as como_estao
from produtos group by upper(codigo) having count(*) > 1
union all
select 'sv_produtos', upper(codigo), count(*), array_agg(codigo order by codigo)
from sv_produtos group by upper(codigo) having count(*) > 1;

-- =====================================================================================================
-- BLOCO 4 — quem aponta para clientes.nome e para produtos.codigo (o que seria atualizado em cascata)
-- =====================================================================================================
select conrelid::regclass as tabela_filha, conname, pg_get_constraintdef(oid) as regra
from pg_constraint
where contype = 'f' and confrelid in ('clientes'::regclass, 'produtos'::regclass)
order by 1;

-- =====================================================================================================
-- BLOCO 5 — triggers do usuário nas tabelas que seriam atualizadas em cascata (as que já causaram baixa duplicada)
-- =====================================================================================================
select event_object_table as tabela, trigger_name, event_manipulation as evento, action_timing as quando
from information_schema.triggers
where trigger_schema = 'public'
  and event_object_table in ('clientes', 'clientes_pendentes', 'produtos', 'entregas', 'vendas', 'movimentos',
                             'fretes', 'romaneios', 'credito_analises', 'crm_clientes', 'crm_contatos', 'sv_reservas')
order by 1, 2;
