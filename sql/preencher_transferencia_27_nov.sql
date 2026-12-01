-- Preenche o aviso de transferência dos 3 processos criados no Sem Venda pelo script de 27/11/2026
-- (sql/transferencia_varejo_sem_venda.sql): 3093-26, 3044-26 e 3194-26. Origem: Varejo.
-- Motivo informado pelo usuário: TRANSFERÊNCIA DE ESTOQUE. Quem fez não está registrado, então o aviso sai sem "por ...".
-- A hora não está registrada: usa 12:00 de Brasília do dia 27/11/2026 (só a data aparece na ficha).
-- Só preenche processo cujo aviso ainda está vazio; pode rodar de novo sem problema.
-- Rode UMA consulta por vez no Supabase.

-- 1) PREENCHE
update sv_previsoes
set transferencia = jsonb_build_object('de', 'varejo', 'em', '2026-11-27T12:00:00-03:00'::timestamptz, 'motivo', 'TRANSFERÊNCIA DE ESTOQUE')
where numero_processo in ('3093-26', '3044-26', '3194-26')
  and transferencia is null;

-- 2) CONFERE: devem voltar os 3 processos (se faltar algum, ele não existe no Sem Venda com esse número)
select numero_processo, status, armazem, transferencia
from sv_previsoes
where numero_processo in ('3093-26', '3044-26', '3194-26')
order by numero_processo;
