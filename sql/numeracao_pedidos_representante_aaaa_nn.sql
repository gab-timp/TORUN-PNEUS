-- Numeração única dos pedidos dos representantes: AAAA-NN (ex.: 2026-01), sequência contínua
-- entre TODOS os representantes, reiniciando a cada ano (ano em horário de Brasília).
-- Antes: contador individual por representante (representante_contadores), número inteiro.
-- Pedidos até 07/12/2026 NÃO são mexidos. A renumeração dos de terça (08/12) em diante é outro script.
-- Pode rodar antes ou depois do deploy do front: o front antigo (padStart 6) aceita o texto "2026-01" sem alterar.

create table if not exists numeracao_pedidos_representante (
  ano integer primary key,
  ultimo_numero integer not null default 0
);
alter table numeracao_pedidos_representante enable row level security;
-- sem policies de propósito: só a função (security definer) mexe na tabela.

-- o tipo de retorno muda (integer -> text), então não dá para usar só CREATE OR REPLACE
drop function if exists public.proximo_numero_pedido_representante();

create function public.proximo_numero_pedido_representante()
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ano integer := extract(year from (now() at time zone 'America/Sao_Paulo'))::integer;
  v_num integer;
begin
  -- upsert atômico: dois representantes salvando ao mesmo tempo nunca recebem o mesmo número
  insert into numeracao_pedidos_representante as t (ano, ultimo_numero)
  values (v_ano, 1)
  on conflict (ano) do update set ultimo_numero = t.ultimo_numero + 1
  returning t.ultimo_numero into v_num;

  return v_ano::text || '-' || lpad(v_num::text, 2, '0');
end;
$$;

revoke all on function public.proximo_numero_pedido_representante() from public;
grant execute on function public.proximo_numero_pedido_representante() to authenticated;

-- conferência (não consome número): deve listar 1 função e a tabela vazia
select (select count(*) from pg_proc where proname = 'proximo_numero_pedido_representante') as funcao,
       (select count(*) from numeracao_pedidos_representante) as linhas_contador;
