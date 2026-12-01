-- PADRONIZA os status do Estoque Previsto do VAREJO com os do Sem Venda.
--
--   Varejo passa a ter: AGUARDANDO PRONTIDÃO, AGUARDANDO EMBARQUE, PROCESSO EM AGUA, AGUARDANDO PRESENÇA,
--                       PRESENCIADO, NACIONALIZADO, AG RETIRADA DO PORTO, FINALIZADO
--   (o Sem Venda é igual, mais FATURADO, que só existe lá)
--
--   Sai:   ATRACADO                      -> vira AGUARDANDO PRESENÇA
--   Troca: AGUARDANDO RETIRADA DO PORTO  -> NACIONALIZADO, AG RETIRADA DO PORTO
--   Entra: PRESENCIADO (depois de AGUARDANDO PRESENÇA)
--
-- Os status são texto livre no banco (sem CHECK), então só os UPDATEs abaixo são necessários.
-- ORDEM: rode este SQL junto com a publicação do site novo (app.js v=316). Enquanto o SQL não rodar, o card que
-- estiver em ATRACADO ou AGUARDANDO RETIRADA DO PORTO não aparece em nenhuma coluna do quadro novo (nenhum dado se
-- perde, é só trocar o texto).
--
-- DEPOIS rode de novo sql/transferir_processo_varejo_sem_venda.sql (create or replace, pode repetir): a função
-- transferir_processo_para_varejo passa a aceitar a lista nova de status.

update previsoes set status = 'AGUARDANDO PRESENÇA' where status = 'ATRACADO';
update previsoes set status = 'NACIONALIZADO, AG RETIRADA DO PORTO' where status = 'AGUARDANDO RETIRADA DO PORTO';

-- Confere: não deve sobrar processo em ATRACADO nem em AGUARDANDO RETIRADA DO PORTO.
select status, count(*) as processos
from previsoes
group by status
order by status;
