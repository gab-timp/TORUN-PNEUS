-- PROPOSTA x PEDIDO no portal do representante (decidido com o usuario em 02/12/2026).
--
--   Novo Pedido  -> grava direto em ENTRADA (a trigger sincronizar_estoque_pedido ja baixa o estoque).
--   Nova Proposta -> grava em PRE_VENDA (sem baixa). O representante confirma (vai para ENTRADA)
--                    ou declina (vira DECLINADA, fica arquivada e entra na metrica do Meu Desempenho).
--
-- O que este script faz:
--   1. Colunas novas em entregas: nasceu_proposta, confirmada_em, declinada_em, declinada_motivo, declinada_obs.
--   2. Libera a etapa DECLINADA no check de etapas.
--   3. Trava de estoque no banco, so para o login de representante: nao deixa o pedido entrar em ENTRADA
--      (insert direto, ou saindo de PRE_VENDA) se alguma medida pedir mais do que o saldo.
--      Nao mexe no escritorio nem em scripts rodados no SQL Editor.
--
-- RODE ANTES de publicar o site (o portal passa a gravar as colunas novas).
-- Nao mexe em nenhuma linha existente (sem UPDATE), entao nenhuma trigger de dados dispara.

begin;

-- 1) colunas -----------------------------------------------------------------
alter table entregas add column if not exists nasceu_proposta   boolean not null default false;
alter table entregas add column if not exists confirmada_em     timestamptz;
alter table entregas add column if not exists declinada_em      timestamptz;
alter table entregas add column if not exists declinada_motivo  text;
alter table entregas add column if not exists declinada_obs     text;

-- 2) etapa DECLINADA ---------------------------------------------------------
alter table entregas drop constraint if exists entregas_etapa_check;
alter table entregas add constraint entregas_etapa_check check (
  etapa in (
    'PRE_VENDA', 'ENTRADA', 'AUTORIZACAO_GERENCIA', 'ANALISE_CREDITO', 'AGUARDANDO_PAGAMENTO',
    'VALIDACAO_TRANSPORTE', 'FATURAMENTO', 'SEPARACAO', 'AGUARDANDO_COLETA', 'COLETA', 'RASTREIO',
    'FINALIZADOS', 'FINANCEIRO', 'DECLINADA'
  )
);

-- 3) trava de estoque (so representante) ---------------------------------------
create or replace function travar_estoque_representante()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_saldo numeric;
  v_msg text := '';
begin
  if coalesce(current_user_role(), '') <> 'representante' then return NEW; end if;
  if coalesce(NEW.cancelado, false) then return NEW; end if;
  if NEW.etapa in ('PRE_VENDA', 'DECLINADA') then return NEW; end if;
  -- so confere na ENTRADA: pedido novo, ou proposta sendo confirmada
  if TG_OP = 'UPDATE' and OLD.etapa not in ('PRE_VENDA', 'DECLINADA') then return NEW; end if;

  for r in
    select item->>'codigo' as codigo, sum((item->>'quantidade')::numeric) as qtd
    from jsonb_array_elements(coalesce(NEW.itens, '[]'::jsonb)) as item
    where item->>'codigo' is not null and coalesce((item->>'quantidade')::numeric, 0) > 0
    group by item->>'codigo'
  loop
    select coalesce(sum(case when tipo = 'entrada' then quantidade else -quantidade end), 0)
      into v_saldo from movimentos where codigo = r.codigo;
    if r.qtd > v_saldo then
      v_msg := v_msg || case when v_msg = '' then '' else '; ' end
        || coalesce((select medida from produtos where codigo = r.codigo), r.codigo)
        || ' (pedido ' || r.qtd || ', saldo ' || v_saldo || ')';
    end if;
  end loop;

  if v_msg <> '' then
    raise exception 'Estoque insuficiente: %', v_msg;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_travar_estoque_representante on entregas;
create trigger trg_travar_estoque_representante
before insert or update on entregas
for each row
execute function travar_estoque_representante();

commit;

-- CONFERENCIA (rode depois): colunas, etapa e trigger instalados
select column_name from information_schema.columns
 where table_name = 'entregas' and column_name in ('nasceu_proposta','confirmada_em','declinada_em','declinada_motivo','declinada_obs');
select tgname, tgenabled from pg_trigger where tgname = 'trg_travar_estoque_representante';
select pg_get_constraintdef(oid) like '%DECLINADA%' as etapa_declinada_liberada from pg_constraint where conname = 'entregas_etapa_check';
