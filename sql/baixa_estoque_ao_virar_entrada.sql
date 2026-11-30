-- BAIXA DE ESTOQUE JA NA ETAPA "ENTRADA" (antes era so depois da Autorizacao de Gerencia).
--
-- Regra nova (decidida com o usuario em 30/11/2026):
--   1. Pedido que chega em ENTRADA (ou em qualquer etapa depois de PRE_VENDA) ja baixa o estoque como venda.
--      PRE_VENDA continua sem baixa.
--   2. Editar os itens de um pedido que esta em ENTRADA ou na Autorizacao de Gerencia RECALCULA a baixa
--      (altera quantidade, cria a do item novo, apaga a do item removido). O "congelamento" na gerencia
--      (regra de 13/10) deixa de existir.
--   3. Pedido que baixou e VOLTA para PRE_VENDA devolve o estoque: a baixa daquele pedido e apagada
--      (o saldo volta). Ao entrar de novo em ENTRADA, baixa outra vez. Cancelar continua como era
--      (lanca uma entrada de estorno).
--   4. NAO muda: cancelamento, propagacao de NF/pedido nas baixas, trava dos pedidos legados
--      (baixa_manual_legada) e a trava de quem pode tirar o pedido da gerencia (trg_bloquear_saida_autorizacao_gerencia).
--
-- Como e feito: em vez de reescrever a funcao inteira (a viva no banco pode ter diferenca do arquivo do repo),
-- o script le a funcao VIVA com pg_get_functiondef, troca 4 trechos de uma linha e confere que cada trecho
-- existe uma unica vez. Se algum nao for achado, PARA sem mudar nada e me avise.
--
-- ENSAIO PRIMEIRO (v_ensaio = true): troca a funcao, testa com um pedido real (volta para PRE_VENDA, entra em
-- ENTRADA, edita item) e DESFAZ tudo. O resultado aparece como mensagem de erro "ENSAIO OK (nada foi gravado)".
-- So depois de eu ver o ensaio, troque para false e rode de novo.
--
-- TRAVAS: para sem gravar se existir pedido em ENTRADA ou Autorizacao de Gerencia SEM baixa (eles baixariam
-- sozinhos na proxima edicao e o estoque mudaria sem aviso). Se isso acontecer, me mande a lista.

begin;

do $do$
declare
  v_ensaio    boolean := true;   -- <<< troque para false so depois do ensaio aprovado
  v_def       text;
  v_novo      text;
  v_sem_baixa text;
  v_id        text;
  v_ped       text;
  n_antes     numeric;
  n_a         numeric;
  n_b         numeric;
  n_c         numeric;
  soma_itens  numeric;
  a1 text := $a$idx_ag int := array_position(ordem, 'AUTORIZACAO_GERENCIA');$a$;
  b1 text := $b$idx_ag int := array_position(ordem, 'PRE_VENDA'); -- nome historico: a baixa agora comeca DEPOIS de PRE_VENDA (em ENTRADA)$b$;
  a2 text := $a$if ja_deduziu and passou_ag and (itens_mudaram or not passou_ag_antes) then$a$;
  b2 text := $b$if TG_OP = 'UPDATE' and NEW.etapa = 'PRE_VENDA' and ja_deduziu and passou_ag_antes then
    -- voltou para PRE_VENDA depois de baixar: devolve ao estoque (apaga a baixa deste pedido)
    delete from movimentos where entrega_id = NEW.id and tipo = 'venda';
    return NEW;
  end if;

  if ja_deduziu and passou_ag and (itens_mudaram or not passou_ag_antes) then$b$;
  a3 text := $a$'Baixa automática de estoque — pedido autorizado'$a$;
  b3 text := $b$'Baixa automática de estoque — pedido em Entrada'$b$;
  a4 text := $a$'Baixa automática de estoque — recalculada ao sair da Autorização de Gerência'$a$;
  b4 text := $b$'Baixa automática de estoque — recalculada ao entrar em Entrada'$b$;
begin
  -- TRAVA 1: pedido ja em ENTRADA/gerencia sem baixa baixaria sozinho na proxima edicao
  select string_agg(coalesce(e.numero_pedido, e.id) || ' (' || e.etapa || ')', ', ') into v_sem_baixa
  from entregas e
  where e.etapa in ('ENTRADA', 'AUTORIZACAO_GERENCIA') and coalesce(e.cancelado, false) = false
    and not coalesce(e.baixa_manual_legada, false)
    and not exists (select 1 from movimentos m where m.entrega_id = e.id and m.tipo = 'venda');
  if v_sem_baixa is not null then
    raise exception 'Parei sem gravar: estes pedidos estão em ENTRADA/Gerência SEM baixa e baixariam sozinhos na próxima edição: %. Me avise antes de seguir.', v_sem_baixa;
  end if;

  -- le a funcao viva e confere os trechos
  v_def := pg_get_functiondef('sincronizar_estoque_pedido'::regproc);
  if position('baixa_manual_legada' in v_def) = 0 then
    raise exception 'Parei sem gravar: a função viva não tem baixa_manual_legada (versão diferente da esperada). Me mande select pg_get_functiondef(''sincronizar_estoque_pedido''::regproc).';
  end if;

  if (length(v_def) - length(replace(v_def, a1, ''))) <> length(a1) then
    raise exception 'Parei sem gravar: trecho 1 (início da gerência) não encontrado uma única vez na função viva.';
  end if;
  if (length(v_def) - length(replace(v_def, a2, ''))) <> length(a2) then
    raise exception 'Parei sem gravar: trecho 2 (recálculo) não encontrado uma única vez na função viva.';
  end if;
  if (length(v_def) - length(replace(v_def, a3, ''))) <> length(a3) then
    raise exception 'Parei sem gravar: trecho 3 (texto da baixa) não encontrado uma única vez na função viva.';
  end if;
  if (length(v_def) - length(replace(v_def, a4, ''))) <> length(a4) then
    raise exception 'Parei sem gravar: trecho 4 (texto do recálculo) não encontrado uma única vez na função viva.';
  end if;

  v_novo := replace(replace(replace(replace(v_def, a1, b1), a2, b2), a3, b3), a4, b4);
  execute v_novo;

  -- ENSAIO: testa com um pedido real e desfaz
  if v_ensaio then
    select e.id, e.numero_pedido into v_id, v_ped
    from entregas e
    where coalesce(e.cancelado, false) = false
      and e.etapa in ('FATURAMENTO','SEPARACAO','AGUARDANDO_COLETA','COLETA','RASTREIO','FINALIZADOS')
      and not coalesce(e.baixa_manual_legada, false)
      and (e.itens->0->>'codigo') is not null
      and exists (select 1 from movimentos m where m.entrega_id = e.id and m.tipo = 'venda' and m.codigo = e.itens->0->>'codigo')
    order by e.data desc
    limit 1;

    if v_id is null then
      raise exception 'ENSAIO: a função foi trocada, mas não achei pedido depois da gerência com baixa para testar (nada foi gravado).';
    end if;

    select coalesce(sum(quantidade), 0) into n_antes from movimentos where entrega_id = v_id and tipo = 'venda';

    -- a) volta para PRE_VENDA: a baixa some (estoque devolvido)
    update entregas set etapa = 'PRE_VENDA' where id = v_id;
    select coalesce(sum(quantidade), 0) into n_a from movimentos where entrega_id = v_id and tipo = 'venda';

    -- b) entra em ENTRADA: baixa de novo, igual aos itens
    update entregas set etapa = 'ENTRADA' where id = v_id;
    select coalesce(sum(quantidade), 0) into n_b from movimentos where entrega_id = v_id and tipo = 'venda';

    -- c) edita um item (+2) ja em ENTRADA: recalcula
    update entregas
    set itens = jsonb_set(itens, '{0,quantidade}', to_jsonb(coalesce((itens->0->>'quantidade')::numeric, 0) + 2))
    where id = v_id;
    select coalesce(sum(quantidade), 0) into n_c from movimentos where entrega_id = v_id and tipo = 'venda';

    select coalesce(sum((it->>'quantidade')::numeric), 0) into soma_itens
    from entregas e, jsonb_array_elements(coalesce(e.itens, '[]'::jsonb)) it
    where e.id = v_id and it->>'codigo' is not null and coalesce((it->>'quantidade')::numeric, 0) > 0;

    raise exception 'ENSAIO OK (nada foi gravado) com o pedido %: baixas antes=%; a) voltou para PRE_VENDA=% (esperado 0); b) entrou em ENTRADA=% (esperado % = itens de antes); c) editou +2 em ENTRADA=% (esperado % = soma dos itens agora).',
      v_ped, n_antes, n_a, n_b, n_antes, n_c, soma_itens;
  end if;
end
$do$;

commit;

-- CONFERENCIA (rode depois do commit de verdade): a funcao viva ja tem a regra nova
select
  position($t$array_position(ordem, 'PRE_VENDA')$t$ in pg_get_functiondef('sincronizar_estoque_pedido'::regproc)) > 0 as baixa_comeca_em_entrada,
  position($t$voltou para PRE_VENDA depois de baixar$t$ in pg_get_functiondef('sincronizar_estoque_pedido'::regproc)) > 0 as volta_para_pre_venda_devolve,
  position($t$pedido autorizado$t$ in pg_get_functiondef('sincronizar_estoque_pedido'::regproc)) = 0 as texto_antigo_removido;
