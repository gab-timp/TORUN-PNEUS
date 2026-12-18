-- Lista editável de FORMAS DE PAGAMENTO do Sem Venda (lista = 'sv_forma_pagamento' em listas_opcoes), em Administração > Listas e opções.
-- Vale para a reserva, a venda e a edição da reserva do Sem Venda (sv_reservas.forma_pagamento e a divisão do pagamento).
-- O Varejo, os pedidos e o portal do representante têm as suas formas e NÃO mudam: lá cada forma carrega regra (PIX e DINHEIRO pagam
-- na hora, boleto passa pela análise de crédito).
--
-- Valores iniciais = o que o código tinha: PIX, CARTÃO, BOLETO PRÓPRIO (a tela mostra BOLETO) ativos, e BOLETO TRADEMASTER na lista mas
-- DESATIVADO (já tinha saído das opções; reservas antigas o guardam). Sempre em maiúsculas, como no Varejo. Nada existente muda.
--
-- A TRAVA DO BANCO: hoje a coluna sv_reservas.forma_pagamento tem uma trava fixa com as 4 formas (sv_reservas_forma_pagamento_check).
-- Ela sai e entra um GATILHO que consulta a lista: quando a forma de uma reserva é gravada ou muda, tem de ser uma forma QUE ESTÁ NA
-- LISTA (ativa ou desativada), senão o banco recusa um nome que não existe. Desativar uma forma só a tira do que a tela oferece
-- em reserva e venda novas: uma reserva antiga de BOLETO TRADEMASTER (desativado) continua podendo ser vendida em parcial e ter a venda
-- desfeita, que grava essa forma de volta. Se a lista ainda não existir no banco, o gatilho aceita as 4 formas antigas.
--
-- RENOMEAR (renomear_forma_pagamento_sv) troca o texto, numa transação só, em sv_reservas.forma_pagamento, em cada item da divisão
-- do pagamento (sv_reservas.divisao_pagamento) e na lista. Com p_confirmar = false só conta (prévia). O BOLETO TRADEMASTER não pode
-- ser renomeado: a tela de venda usa esse nome para pedir o valor recebido (deságio). Renomear faz UPDATE em sv_reservas, cujos
-- gatilhos (conferido em 16/12/2026) são a trava de saldo, que não age quando só a forma muda, e o de data de alteração.
-- Adicionar, reordenar e desativar não mexem em nenhuma reserva.
--
-- Depende de sql/listas_opcoes.sql, de sql/listas_opcoes_catalogo.sql (reordenar_lista_opcoes e a regra de maiúsculas) e de
-- sql/sem_venda_forma_pagamento.sql (as colunas). Rode ANTES do deploy do site. É aditivo: o site antigo continua funcionando e o
-- site novo funciona sem estas linhas (usa as formas de sempre). Rode o script INTEIRO no SQL Editor do Supabase.

-- 1) sempre em maiúsculas, como as formas do Varejo (o mesmo conjunto de listas de sql/listas_opcoes_catalogo.sql, mais esta)
alter table listas_opcoes drop constraint if exists listas_opcoes_caixa_alta_chk;
alter table listas_opcoes add constraint listas_opcoes_caixa_alta_chk
  check (lista not in ('previsto_status', 'catalogo_regiao', 'catalogo_condicao', 'sv_forma_pagamento') or valor = upper(valor));

-- 2) não repetir um nome que difira só por maiúscula, dentro de cada lista (o mesmo índice das outras listas)
create unique index if not exists listas_opcoes_lista_valor_ci_idx on listas_opcoes (lista, lower(valor));

-- 3) valores iniciais = o que o código tinha. BOLETO TRADEMASTER já entra desativado.
insert into listas_opcoes (lista, valor, ordem, ativo, cor, fixo, extra) values
  ('sv_forma_pagamento', 'PIX', 10, true, null, false, '{}'),
  ('sv_forma_pagamento', 'CARTÃO', 20, true, null, false, '{}'),
  ('sv_forma_pagamento', 'BOLETO PRÓPRIO', 30, true, null, false, '{}'),
  ('sv_forma_pagamento', 'BOLETO TRADEMASTER', 40, false, null, false, '{}')
on conflict (lista, valor) do nothing;

-- 4) o gatilho que substitui a trava fixa: a forma gravada ou alterada tem de existir na lista (ativa ou desativada)
create or replace function sv_reservas_valida_forma()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.forma_pagamento is null then
    return new;
  end if;
  -- só confere quando o valor muda: as reservas antigas e as edições que não mexem na forma passam direto
  if tg_op = 'UPDATE' and new.forma_pagamento is not distinct from old.forma_pagamento then
    return new;
  end if;
  if not exists (select 1 from listas_opcoes where lista = 'sv_forma_pagamento') then
    -- a lista ainda não está no banco: vale o que a trava antiga aceitava
    if new.forma_pagamento in ('PIX', 'CARTÃO', 'BOLETO PRÓPRIO', 'BOLETO TRADEMASTER') then
      return new;
    end if;
  elsif exists (select 1 from listas_opcoes where lista = 'sv_forma_pagamento' and valor = new.forma_pagamento) then
    return new;
  end if;
  raise exception 'A forma de pagamento "%" não existe na lista de formas do Sem Venda (Administração > Listas e opções).', new.forma_pagamento
    using errcode = '23514';
end;
$$;

drop trigger if exists sv_reservas_valida_forma_trg on sv_reservas;
create trigger sv_reservas_valida_forma_trg
  before insert or update of forma_pagamento on sv_reservas
  for each row execute function sv_reservas_valida_forma();

-- 5) agora a trava fixa pode sair (o gatilho já está valendo)
alter table sv_reservas drop constraint if exists sv_reservas_forma_pagamento_check;

-- 6) quantas reservas usam cada forma, na forma única ou dentro da divisão do pagamento (coluna "Em uso" da tela). Só lê.
create or replace function sv_forma_em_uso()
returns table (valor text, reservas bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador.';
  end if;
  return query
    select u.forma::text, count(distinct u.id)
    from (
      select r.id, r.forma_pagamento as forma from sv_reservas r where coalesce(btrim(r.forma_pagamento), '') <> ''
      union all
      select r.id, e->>'forma_pagamento'
      from sv_reservas r,
           jsonb_array_elements(case when jsonb_typeof(r.divisao_pagamento) = 'array' then r.divisao_pagamento else '[]'::jsonb end) e
      where coalesce(btrim(e->>'forma_pagamento'), '') <> ''
    ) u
    group by u.forma;
end;
$$;

-- 7) renomear forma, com prévia. p_confirmar = false: só devolve a contagem e não grava nada.
--    p_confirmar = true: troca o nome nas reservas, na divisão do pagamento e na lista (uma transação).
create or replace function renomear_forma_pagamento_sv(p_de text, p_para text, p_confirmar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_de text := btrim(coalesce(p_de, ''));
  v_para text := upper(regexp_replace(btrim(coalesce(p_para, '')), '\s+', ' ', 'g'));
  v_res bigint;
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador pode renomear.';
  end if;
  if not exists (select 1 from listas_opcoes o where o.lista = 'sv_forma_pagamento' and o.valor = v_de) then
    raise exception '"%" não está na lista de formas de pagamento.', v_de;
  end if;
  if v_de = 'BOLETO TRADEMASTER' then
    raise exception 'BOLETO TRADEMASTER não pode ser renomeado: a tela de venda usa esse nome para pedir o valor recebido.';
  end if;
  if v_para = '' or char_length(v_para) > 60 then
    raise exception 'Digite um nome de até 60 caracteres.';
  end if;
  if v_para = v_de then
    raise exception 'O nome novo é igual ao atual.';
  end if;
  if exists (select 1 from listas_opcoes o where o.lista = 'sv_forma_pagamento' and lower(o.valor) = lower(v_para) and o.valor <> v_de) then
    raise exception 'Já existe "%" na lista de formas de pagamento.', v_para;
  end if;

  select count(distinct u.id) into v_res
  from (
    select r.id from sv_reservas r where r.forma_pagamento = v_de
    union all
    select r.id from sv_reservas r
    where jsonb_typeof(r.divisao_pagamento) = 'array'
      and exists (select 1 from jsonb_array_elements(r.divisao_pagamento) e where e->>'forma_pagamento' = v_de)
  ) u;

  if p_confirmar then
    -- a lista primeiro: o gatilho das reservas só aceita um nome que exista nela
    update listas_opcoes set valor = v_para where lista = 'sv_forma_pagamento' and valor = v_de;
    update sv_reservas set forma_pagamento = v_para where forma_pagamento = v_de;
    update sv_reservas r
    set divisao_pagamento = (
      select coalesce(jsonb_agg(case when e->>'forma_pagamento' = v_de then jsonb_set(e, '{forma_pagamento}', to_jsonb(v_para)) else e end order by ord), '[]'::jsonb)
      from jsonb_array_elements(r.divisao_pagamento) with ordinality as x(e, ord)
    )
    where jsonb_typeof(r.divisao_pagamento) = 'array'
      and exists (select 1 from jsonb_array_elements(r.divisao_pagamento) e where e->>'forma_pagamento' = v_de);
  end if;

  return jsonb_build_object('de', v_de, 'para', v_para, 'reservas', v_res, 'aplicado', p_confirmar);
end;
$$;

revoke all on function sv_forma_em_uso() from public, anon;
revoke all on function renomear_forma_pagamento_sv(text, text, boolean) from public, anon;
grant execute on function sv_forma_em_uso() to authenticated;
grant execute on function renomear_forma_pagamento_sv(text, text, boolean) to authenticated;

notify pgrst, 'reload schema';

-- confere: as 4 formas (TRADEMASTER desativada), o gatilho novo e nenhuma trava fixa de forma de pagamento sobrando
select lista, valor, ordem, ativo from listas_opcoes where lista = 'sv_forma_pagamento' order by ordem;
