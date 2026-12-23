-- PEDIDO COM MAIS DE UMA FORMA DE PAGAMENTO -- decidido com o usuario em 23/12/2026 (mockup pagamento-dividido).
--
--   * entregas.divisao_pagamento = [{ "forma_pagamento", "valor", "parcelamento" }], só quando há 2 formas ou mais.
--     entregas.forma_pagamento continua preenchida com a forma principal (BOLETO quando há boleto na divisão).
--   * Só a PARTE EM BOLETO consome o limite de crédito. Divisão que não fecha com o total do pedido (ex.: o escritório
--     mudou os itens e não refez a divisão) conta o pedido INTEIRO.
--   * Representante não grava divisão com soma diferente do total do pedido.
--
-- Substitui duas funções de sql/credito_analise_pedido.sql (pedidos_boleto_nao_faturados e
-- travar_boleto_credito_representante); o resto daquele arquivo continua valendo. RODE DEPOIS dele (já rodado).
-- Se rodar credito_analise_pedido.sql ou credito_boleto_pedido_representante.sql de novo, rode este em seguida.
-- RODE ESTE ARQUIVO ANTES de publicar o site. Pode rodar de novo à vontade. Não faz UPDATE em linha nenhuma.

begin;

alter table entregas add column if not exists divisao_pagamento jsonb;

-- quanto do pedido é boleto ---------------------------------------------------------------
create or replace function valor_boleto_entrega(p_itens jsonb, p_forma text, p_divisao jsonb)
returns numeric
language sql
immutable
as $$
  with t as (
    select coalesce(sum(coalesce(
             nullif(i->>'valorTotal', '')::numeric,
             nullif(i->>'quantidade', '')::numeric * nullif(i->>'valorUnitario', '')::numeric,
             0)), 0) as total
    from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) i
  ),
  d as (
    select count(*) as n,
           coalesce(sum(nullif(x->>'valor', '')::numeric), 0) as soma,
           coalesce(sum(nullif(x->>'valor', '')::numeric) filter (where upper(coalesce(x->>'forma_pagamento', '')) like 'BOLETO%'), 0) as boleto,
           coalesce(bool_or(upper(coalesce(x->>'forma_pagamento', '')) like 'BOLETO%'), false) as tem_boleto
    from jsonb_array_elements(case when jsonb_typeof(p_divisao) = 'array' then p_divisao else '[]'::jsonb end) x
  )
  select case
           when d.n > 1 and abs(d.soma - t.total) <= 0.01 then d.boleto
           when upper(coalesce(p_forma, '')) like 'BOLETO%' or (d.n > 1 and d.tem_boleto) then t.total
           else 0
         end
  from t cross join d;
$$;

-- pedidos de boleto sem venda: agora soma só a parte em boleto -----------------------------
create or replace function pedidos_boleto_nao_faturados(p_nomes text[], p_excluir_entrega text default null)
returns table(cliente text, valor numeric)
language sql
stable
security definer
set search_path = public
as $$
  select e.cliente,
         coalesce(sum(valor_boleto_entrega(e.itens, e.forma_pagamento, e.divisao_pagamento)), 0) as valor
  from entregas e
  where e.cliente = any(p_nomes)
    and not coalesce(e.cancelado, false)
    and e.etapa not in ('PRE_VENDA', 'DECLINADA', 'FINALIZADOS', 'FINANCEIRO')
    and coalesce(e.credito_status, '') <> 'negado'
    and (upper(coalesce(e.forma_pagamento, '')) like 'BOLETO%' or e.divisao_pagamento is not null)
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

-- a trava (mesma de credito_analise_pedido.sql, contando só o boleto) ------------------------
create or replace function travar_boleto_credito_representante()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  v_valor numeric;
  v_total numeric;
  v_soma numeric;
  v_rep boolean := coalesce(current_user_role(), '') = 'representante';
  v_boleto boolean;
begin
  -- 0) trocaram a forma por fora (tela antiga aberta) e a divisão ficou para trás: ela perde o sentido
  if TG_OP = 'UPDATE' then
    if NEW.forma_pagamento is distinct from OLD.forma_pagamento
       and NEW.divisao_pagamento is not distinct from OLD.divisao_pagamento
       and NEW.divisao_pagamento is not null
       and not exists (select 1 from jsonb_array_elements(NEW.divisao_pagamento) x
                        where x->>'forma_pagamento' = NEW.forma_pagamento) then
      NEW.divisao_pagamento := null;
    end if;
  end if;

  v_boleto := upper(coalesce(NEW.forma_pagamento, '')) like 'BOLETO%'
    or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(NEW.divisao_pagamento) = 'array' then NEW.divisao_pagamento else '[]'::jsonb end) x
                where upper(coalesce(x->>'forma_pagamento', '')) like 'BOLETO%');

  -- 1) o representante não escreve nas colunas de crédito: vazio no insert, valor antigo no update
  if v_rep then
    if TG_OP = 'INSERT' then
      NEW.credito_status := null; NEW.credito_excede := null; NEW.credito_decidido_em := null;
      NEW.credito_decidido_por := null; NEW.credito_motivo := null; NEW.credito_obs := null;
      NEW.credito_limite_novo := null; NEW.credito_validade_nova := null; NEW.credito_email_em := null;
    else
      NEW.credito_status := OLD.credito_status; NEW.credito_excede := OLD.credito_excede;
      NEW.credito_decidido_em := OLD.credito_decidido_em; NEW.credito_decidido_por := OLD.credito_decidido_por;
      NEW.credito_motivo := OLD.credito_motivo; NEW.credito_obs := OLD.credito_obs;
      NEW.credito_limite_novo := OLD.credito_limite_novo; NEW.credito_validade_nova := OLD.credito_validade_nova;
      NEW.credito_email_em := OLD.credito_email_em;
    end if;

    -- a divisão que o representante grava precisa fechar com o total do pedido
    if NEW.divisao_pagamento is not null and (TG_OP = 'INSERT'
         or NEW.divisao_pagamento is distinct from OLD.divisao_pagamento or NEW.itens is distinct from OLD.itens) then
      select coalesce(sum(coalesce(
               nullif(i->>'valorTotal', '')::numeric,
               nullif(i->>'quantidade', '')::numeric * nullif(i->>'valorUnitario', '')::numeric,
               0)), 0)
        into v_total from jsonb_array_elements(coalesce(NEW.itens, '[]'::jsonb)) i;
      select coalesce(sum(nullif(x->>'valor', '')::numeric), 0) into v_soma from jsonb_array_elements(NEW.divisao_pagamento) x;
      if abs(v_soma - v_total) > 0.01
         or exists (select 1 from jsonb_array_elements(NEW.divisao_pagamento) x
                     where coalesce(x->>'forma_pagamento', '') = '' or coalesce(nullif(x->>'valor', '')::numeric, 0) <= 0) then
        raise exception 'A soma das formas de pagamento precisa bater com o total do pedido.';
      end if;
    end if;
  end if;

  -- 2) pedido esperando análise de crédito não sai da coluna por arrasto nem por edição da etapa:
  --    só a função decidir_credito_pedido (que troca o status junto) ou o cancelamento
  if TG_OP = 'UPDATE' and OLD.credito_status = 'em_analise' and NEW.credito_status = 'em_analise'
     and NEW.etapa <> 'ANALISE_CREDITO' and not coalesce(NEW.cancelado, false) and v_boleto then
    raise exception 'Este pedido está aguardando a análise de crédito. Aprove ou negue pela janela do pedido.';
  end if;

  -- 3) deixou de ser boleto: a análise pendente e a marca de negado perdem o sentido
  if TG_OP = 'UPDATE' and not v_boleto and NEW.credito_status in ('em_analise', 'negado') then
    NEW.credito_status := null; NEW.credito_excede := null;
    if NEW.etapa = 'ANALISE_CREDITO' then NEW.etapa := 'ENTRADA'; end if;
  end if;

  -- 4) pedido negado no boleto não passa de Pedido (ENTRADA) enquanto não for ajustado
  if NEW.credito_status = 'negado' and v_boleto and not coalesce(NEW.cancelado, false)
     and NEW.etapa not in ('PRE_VENDA', 'ENTRADA', 'DECLINADA') then
    raise exception 'Crédito negado para este pedido. Reduza os itens, troque a forma de pagamento ou cancele o pedido.';
  end if;

  -- daqui para baixo, só o login de representante é conferido (escritório e scripts não são barrados)
  if not v_rep then return NEW; end if;
  if coalesce(NEW.cancelado, false) then return NEW; end if;
  if NEW.etapa in ('PRE_VENDA', 'DECLINADA') then return NEW; end if;
  if not v_boleto then return NEW; end if;
  -- pedido já em andamento só é conferido de novo se mudou a forma, a divisão do pagamento ou os itens
  if TG_OP = 'UPDATE'
     and OLD.etapa not in ('PRE_VENDA', 'DECLINADA')
     and OLD.forma_pagamento is not distinct from NEW.forma_pagamento
     and OLD.divisao_pagamento is not distinct from NEW.divisao_pagamento
     and OLD.itens is not distinct from NEW.itens then
    return NEW;
  end if;

  v_valor := valor_boleto_entrega(NEW.itens, NEW.forma_pagamento, NEW.divisao_pagamento);

  select * into c from credito_boleto_cliente_bruto(NEW.cliente, NEW.id);

  if not found or c.sem_limite then
    raise exception 'Crédito: este cliente não tem limite de crédito liberado. Boleto não pode ser usado.';
  end if;
  if c.vencida then
    raise exception 'Crédito: a análise de crédito deste cliente venceu em %. Boleto não pode ser usado até o financeiro renovar a análise. Envie os documentos do cliente de novo (aviso em Meu desempenho).',
      to_char(c.validade, 'DD/MM/YYYY');
  end if;

  if v_valor > c.disponivel then
    -- passa do disponível: o pedido é aceito e espera a decisão do financeiro
    NEW.etapa := 'ANALISE_CREDITO';
    NEW.credito_status := 'em_analise';
    NEW.credito_excede := round(v_valor - greatest(c.disponivel, 0), 2);
    NEW.credito_decidido_em := null; NEW.credito_decidido_por := null; NEW.credito_motivo := null;
    NEW.credito_obs := null; NEW.credito_limite_novo := null; NEW.credito_validade_nova := null;
    NEW.credito_email_em := null;
  elsif NEW.credito_status in ('em_analise', 'negado') then
    -- depois de ajustado, o pedido negado cabe no limite: libera
    NEW.credito_status := null; NEW.credito_excede := null;
  end if;
  return NEW;
end;
$$;

commit;

-- CONFERENCIA (rode depois, sozinha). Deve voltar: coluna 1, funcao 1, teste 40.
select
  (select count(*) from information_schema.columns where table_name = 'entregas' and column_name = 'divisao_pagamento') as coluna,
  (select count(*) from pg_proc where proname = 'valor_boleto_entrega') as funcao,
  valor_boleto_entrega('[{"valorTotal":100}]', 'BOLETO',
    '[{"forma_pagamento":"PIX","valor":60},{"forma_pagamento":"BOLETO","valor":40}]') as teste;
