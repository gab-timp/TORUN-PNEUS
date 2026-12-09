-- TRAVA DE CRÉDITO NO BOLETO (portal do representante) -- decidido com o usuario em 09/12/2026.
--
-- Pedido com forma de pagamento BOLETO (qualquer boleto: "BOLETO", "BOLETO PRÓPRIO", "BOLETO TRADEMASTER")
-- NÃO passa quando:
--   1. o cliente não tem limite de crédito liberado (limite vazio ou zero);
--   2. a análise de crédito está vencida (validade anterior a hoje; vale até o fim do dia do vencimento);
--   3. o valor do pedido é maior que o limite disponível.
--
-- Limite disponível = limite - saldo em aberto das vendas (parcelas ainda não pagas, como no Contas a Receber)
--                          - pedidos de BOLETO já colocados e ainda sem venda registrada.
-- Cada parcela marcada como paga no Contas a Receber devolve o valor ao disponível (saldo_em_aberto_clientes
-- já é assim). Pedido cancelado/declinado deixa de contar.
--
-- Só pedido consome limite (etapa ENTRADA em diante). Proposta (PRE_VENDA) e DECLINADA não contam; o boleto
-- da proposta é conferido quando o representante a confirma (PRE_VENDA -> ENTRADA).
--
-- Um pedido deixa de contar como "não faturado" quando existe venda do mesmo cliente com o mesmo nº de NF
-- ou o mesmo nº de pedido (comparados só pelos dígitos, sem zeros à esquerda), ou quando está em
-- FINALIZADOS/FINANCEIRO (já passou do faturamento).
--
-- A trava no banco vale só para o login de representante (igual à trava de estoque): escritório e scripts
-- do SQL Editor não são barrados.
--
-- Representante só vê os valores de crédito (limite, em aberto, disponível, validade) dos SEUS clientes;
-- dos clientes de outros representantes a tela recebe só o veredito, sem números.
--
-- RODE ANTES de publicar o site (a tela chama credito_boleto_cliente). Pode rodar de novo à vontade
-- (se uma versão anterior deste arquivo já rodou, esta substitui a função).
-- Não faz UPDATE em nenhuma linha existente, então nenhuma trigger de dados dispara.

begin;

-- 1) pedidos de boleto ainda sem venda, por cliente ---------------------------------
create or replace function pedidos_boleto_nao_faturados(p_nomes text[], p_excluir_entrega text default null)
returns table(cliente text, valor numeric)
language sql
stable
security definer
set search_path = public
as $$
  select e.cliente,
         coalesce(sum(
           (select coalesce(sum(coalesce(
                     nullif(i->>'valorTotal', '')::numeric,
                     nullif(i->>'quantidade', '')::numeric * nullif(i->>'valorUnitario', '')::numeric,
                     0)), 0)
              from jsonb_array_elements(coalesce(e.itens, '[]'::jsonb)) i)
         ), 0) as valor
  from entregas e
  where e.cliente = any(p_nomes)
    and not coalesce(e.cancelado, false)
    and e.etapa not in ('PRE_VENDA', 'DECLINADA', 'FINALIZADOS', 'FINANCEIRO')
    and upper(coalesce(e.forma_pagamento, '')) like 'BOLETO%'
    and (p_excluir_entrega is null or e.id <> p_excluir_entrega)
    and not exists (
      select 1 from vendas v
      where v.cliente = e.cliente
        and (
          (ltrim(regexp_replace(coalesce(v.numero_nf_venda, ''), '\D', '', 'g'), '0') <> ''
            and ltrim(regexp_replace(coalesce(v.numero_nf_venda, ''), '\D', '', 'g'), '0')
              = ltrim(regexp_replace(coalesce(e.numero_nf, ''), '\D', '', 'g'), '0'))
          or
          (ltrim(regexp_replace(coalesce(v.numero_pedido, ''), '\D', '', 'g'), '0') <> ''
            and ltrim(regexp_replace(coalesce(v.numero_pedido, ''), '\D', '', 'g'), '0')
              = ltrim(regexp_replace(coalesce(e.numero_pedido, ''), '\D', '', 'g'), '0'))
        )
    )
  group by e.cliente;
$$;

grant execute on function pedidos_boleto_nao_faturados(text[], text) to authenticated;

-- 2) situação de crédito de um cliente -------------------------------------------------
-- 2a) versão completa, só para uso interno (a trava do banco). Ninguém de fora chama.
create or replace function credito_boleto_cliente_bruto(p_cliente text, p_excluir_entrega text default null)
returns table(
  limite numeric, validade date, em_aberto numeric, pedidos_nao_faturados numeric,
  disponivel numeric, sem_limite boolean, vencida boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select c.limite_credito as lim, c.validade_analise_credito as val,
           coalesce((select s.saldo from saldo_em_aberto_clientes(array[p_cliente]) s limit 1), 0) as aberto,
           coalesce((select n.valor from pedidos_boleto_nao_faturados(array[p_cliente], p_excluir_entrega) n limit 1), 0) as ped
    from clientes c
    where c.nome = p_cliente
  )
  select lim, val, aberto, ped,
         case when lim is null or lim <= 0 then 0 else lim - aberto - ped end,
         (lim is null or lim <= 0),
         (val is not null and val < (now() at time zone 'America/Sao_Paulo')::date)
  from base;
$$;

revoke all on function credito_boleto_cliente_bruto(text, text) from public, anon, authenticated;

-- 2b) versão da tela. Representante só vê os números dos SEUS clientes (cliente com venda ou pedido
-- dele, ou em que ele é sub-representante). Dos clientes de outros representantes ele recebe só o
-- veredito: sem limite / vencida / acima do disponível para o valor informado (p_valor), sem nenhum valor.
-- Quem não é representante (escritório) vê tudo.
-- A versão antiga (2 parâmetros, outro formato de retorno) sai do caminho.
drop function if exists credito_boleto_cliente(text, text);

create or replace function credito_boleto_cliente(p_cliente text, p_excluir_entrega text default null, p_valor numeric default 0)
returns table(
  limite numeric, validade date, em_aberto numeric, pedidos_nao_faturados numeric,
  disponivel numeric, sem_limite boolean, vencida boolean, acima boolean, meu_cliente boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with b as (select * from credito_boleto_cliente_bruto(p_cliente, p_excluir_entrega)),
  m as (
    select (
      coalesce(current_user_role(), '') <> 'representante'
      or exists (
        select 1 from user_roles ur
        where ur.user_id = auth.uid()
          and (
            exists (
              select 1 from vendas v
              where v.cliente = p_cliente
                and (
                  lower(trim(both from ur.nome)) = lower(trim(both from v.vendedor))
                  or exists (
                    select 1
                    from jsonb_array_elements(
                      case when jsonb_typeof(v.sub_representantes) = 'array' then v.sub_representantes else '[]'::jsonb end
                    ) s
                    where lower(trim(both from ur.nome)) = lower(trim(both from s->>'nome'))
                  )
                )
            )
            or exists (
              select 1 from entregas e
              where e.cliente = p_cliente
                and (e.created_by = auth.uid() or lower(trim(both from ur.nome)) = lower(trim(both from e.vendedor)))
            )
          )
      )
    ) as meu
  )
  select case when m.meu then b.limite end,
         case when m.meu then b.validade end,
         case when m.meu then b.em_aberto end,
         case when m.meu then b.pedidos_nao_faturados end,
         case when m.meu then b.disponivel end,
         b.sem_limite,
         b.vencida,
         (not b.sem_limite and coalesce(p_valor, 0) > b.disponivel),
         m.meu
  from b cross join m;
$$;

grant execute on function credito_boleto_cliente(text, text, numeric) to authenticated;

-- 3) trava no banco, só para o login de representante ---------------------------------
create or replace function travar_boleto_credito_representante()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  v_valor numeric;
begin
  if coalesce(current_user_role(), '') <> 'representante' then return NEW; end if;
  if coalesce(NEW.cancelado, false) then return NEW; end if;
  if NEW.etapa in ('PRE_VENDA', 'DECLINADA') then return NEW; end if;
  if upper(coalesce(NEW.forma_pagamento, '')) not like 'BOLETO%' then return NEW; end if;
  -- pedido já em andamento só é conferido de novo se mudou a forma de pagamento ou os itens
  if TG_OP = 'UPDATE'
     and OLD.etapa not in ('PRE_VENDA', 'DECLINADA')
     and OLD.forma_pagamento is not distinct from NEW.forma_pagamento
     and OLD.itens is not distinct from NEW.itens then
    return NEW;
  end if;

  select coalesce(sum(coalesce(
           nullif(i->>'valorTotal', '')::numeric,
           nullif(i->>'quantidade', '')::numeric * nullif(i->>'valorUnitario', '')::numeric,
           0)), 0)
    into v_valor
    from jsonb_array_elements(coalesce(NEW.itens, '[]'::jsonb)) i;

  select * into c from credito_boleto_cliente_bruto(NEW.cliente, NEW.id);

  if not found or c.sem_limite then
    raise exception 'Crédito: este cliente não tem limite de crédito liberado. Boleto não pode ser usado.';
  end if;
  if c.vencida then
    raise exception 'Crédito: a análise de crédito deste cliente venceu em %. Boleto não pode ser usado até o financeiro renovar a análise.',
      to_char(c.validade, 'DD/MM/YYYY');
  end if;
  if v_valor > c.disponivel then
    raise exception 'Crédito: o pedido (R$ %) passa do limite disponível (R$ %).',
      round(v_valor, 2), round(greatest(c.disponivel, 0), 2);
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_travar_boleto_credito_representante on entregas;
create trigger trg_travar_boleto_credito_representante
before insert or update on entregas
for each row
execute function travar_boleto_credito_representante();

commit;

-- CONFERENCIA (rode depois, uma consulta por vez no Supabase) ---------------------------
-- a) as duas funções e a trigger existem:
--   select proname from pg_proc where proname in ('pedidos_boleto_nao_faturados','credito_boleto_cliente','credito_boleto_cliente_bruto','travar_boleto_credito_representante');
--   select tgname, tgenabled from pg_trigger where tgname = 'trg_travar_boleto_credito_representante';
-- b) situação de um cliente (troque o nome):
--   select * from credito_boleto_cliente('NOME DO CLIENTE');
