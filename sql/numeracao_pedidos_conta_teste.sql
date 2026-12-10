-- Conta de teste: pedidos de representante criados por uma conta marcada como teste NÃO consomem
-- a sequência oficial AAAA-NN. Eles recebem TESTE-01, TESTE-02... (contador próprio, nunca reinicia).
-- Depende de numeracao_pedidos_representante_aaaa_nn.sql (já rodado). Pode rodar antes ou depois do deploy do front.
-- Os pedidos de teste já salvos com número 2026-NN NÃO são mexidos aqui (ver o fim do arquivo).

alter table user_roles add column if not exists conta_teste boolean not null default false;

-- o contador dos testes fica na mesma tabela, na linha ano = 0 (nunca colide com um ano real)
create or replace function public.proximo_numero_pedido_representante()
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_teste boolean := coalesce((select conta_teste from user_roles where user_id = auth.uid()), false);
  v_ano integer := case when v_teste then 0
                        else extract(year from (now() at time zone 'America/Sao_Paulo'))::integer end;
  v_num integer;
begin
  -- upsert atômico: duas pessoas salvando ao mesmo tempo nunca recebem o mesmo número
  insert into numeracao_pedidos_representante as t (ano, ultimo_numero)
  values (v_ano, 1)
  on conflict (ano) do update set ultimo_numero = t.ultimo_numero + 1
  returning t.ultimo_numero into v_num;

  if v_teste then
    return 'TESTE-' || lpad(v_num::text, 2, '0');
  end if;
  return v_ano::text || '-' || lpad(v_num::text, 2, '0');
end;
$$;

revoke all on function public.proximo_numero_pedido_representante() from public;
grant execute on function public.proximo_numero_pedido_representante() to authenticated;

-- conferência (não consome número): a coluna existe e a função está viva
select (select count(*) from information_schema.columns where table_name = 'user_roles' and column_name = 'conta_teste') as coluna,
       (select count(*) from pg_proc where proname = 'proximo_numero_pedido_representante') as funcao;

-- DEPOIS de marcar a conta (Administração > Usuários > Editar acesso > Avançado > "Conta de teste"),
-- ou por SQL:
--   update user_roles set conta_teste = true where email = 'EMAIL_DA_CONTA_DE_TESTE';
--
-- Voltar o contador oficial depois de apagar pedidos de teste que já consumiram 2026-NN (só se for o
-- ÚLTIMO número e nenhum pedido real veio depois; confira antes):
--   select numero_pedido, vendedor, data from entregas where numero_pedido like '2026-%' order by numero_pedido;
--   update numeracao_pedidos_representante set ultimo_numero = <ULTIMO_NUMERO_REAL> where ano = 2026;
