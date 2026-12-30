-- SEM VENDA: a trava de saldo passa a contar processos FATURADO como pneu que já chegou.
--
-- A tela (svStatusChegou, semvenda.js) considera chegado FINALIZADO e FATURADO; o gatilho de
-- sql/sem_venda_trava_saldo_reservas.sql só considerava FINALIZADO. Resultado: processo movido para FATURADO
-- aparece com saldo na tela, mas o banco recusa a reserva com "Sem saldo disponível...".
--
-- Não mexe em nenhum dado. Altera só a função viva (pega a definição do banco e troca os três trechos);
-- se o texto não for o esperado, para com erro e não altera nada. Pode rodar mais de uma vez.
-- Rode o script INTEIRO no SQL Editor do Supabase.

do $$
declare
  v_def text;
  v_trecho text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc where proname = 'sv_reservas_confere_saldo';
  if v_def is null then
    raise exception 'A função sv_reservas_confere_saldo não existe no banco.';
  end if;
  if position('FATURADO' in v_def) > 0 then
    return; -- já corrigida
  end if;

  foreach v_trecho in array array['v_prev.status <> ''FINALIZADO''', 'p.status = ''FINALIZADO''', 'pr.status = ''FINALIZADO'''] loop
    if position(v_trecho in v_def) = 0 then
      raise exception 'A função do banco é diferente do esperado (não achei: %). Nada foi alterado.', v_trecho;
    end if;
  end loop;

  v_def := replace(v_def, 'v_prev.status <> ''FINALIZADO''', 'v_prev.status not in (''FINALIZADO'', ''FATURADO'')');
  v_def := replace(v_def, 'pr.status = ''FINALIZADO''', 'pr.status in (''FINALIZADO'', ''FATURADO'')');
  v_def := replace(v_def, 'p.status = ''FINALIZADO''', 'p.status in (''FINALIZADO'', ''FATURADO'')');
  execute v_def;
end $$;

-- confere: tem que sair true
select position('FATURADO' in pg_get_functiondef(oid)) > 0 as trava_conta_faturado
from pg_proc where proname = 'sv_reservas_confere_saldo';
