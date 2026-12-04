-- Novo tipo de cliente / tabela de preço: INDUSTRIA (só pneu Cargas/TBR; regiões SC, RS, PR, SP, MG).
-- RODAR ANTES do deploy do site: sem isto, salvar um cliente/preço/entrega "Indústria" dá erro de constraint.
-- Cada bloco é independente (rode um de cada vez; o Supabase só mostra o resultado da última consulta).

-- 1) o que existe hoje nas colunas (conferência -- deve ser só NULL/REVENDA/FROTA/CONSUMO)
select 'clientes' as tabela, tipo_cliente as valor, count(*) from clientes group by tipo_cliente
union all select 'clientes_pendentes', tipo_cliente, count(*) from clientes_pendentes group by tipo_cliente
union all select 'produtos_precos', tipo_cliente, count(*) from produtos_precos group by tipo_cliente
union all select 'entregas', tabela_preco_tipo_cliente, count(*) from entregas group by tabela_preco_tipo_cliente;

-- 2) libera INDUSTRIA
alter table clientes drop constraint if exists clientes_tipo_cliente_check;
alter table clientes add constraint clientes_tipo_cliente_check check (
  tipo_cliente is null or tipo_cliente in ('REVENDA', 'FROTA', 'CONSUMO', 'INDUSTRIA')
);

alter table clientes_pendentes drop constraint if exists clientes_pendentes_tipo_cliente_check;
alter table clientes_pendentes add constraint clientes_pendentes_tipo_cliente_check check (
  tipo_cliente is null or tipo_cliente in ('REVENDA', 'FROTA', 'CONSUMO', 'INDUSTRIA')
);

alter table produtos_precos drop constraint if exists produtos_precos_tipo_cliente_check;
alter table produtos_precos add constraint produtos_precos_tipo_cliente_check check (
  tipo_cliente in ('REVENDA', 'FROTA', 'CONSUMO', 'INDUSTRIA')
);

alter table entregas drop constraint if exists entregas_tabela_preco_tipo_cliente_check;
alter table entregas add constraint entregas_tabela_preco_tipo_cliente_check check (
  tabela_preco_tipo_cliente is null or tabela_preco_tipo_cliente in ('REVENDA', 'FROTA', 'CONSUMO', 'INDUSTRIA')
);
