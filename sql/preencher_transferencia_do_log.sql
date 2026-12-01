-- Preenche o aviso "Transferido de ..." (coluna transferencia) dos processos que foram transferidos ANTES da coluna existir.
-- Lê as linhas de log_alteracoes gravadas pelas funções transferir_processo_para_* (a descrição traz "novo id <id>").
-- Só mexe em processo cuja coluna transferencia ainda está vazia; pode rodar de novo sem problema.
-- Pré-requisito: sql/transferir_processo_varejo_sem_venda.sql já rodou (cria a coluna).
-- Rode UMA consulta por vez no Supabase (ele só mostra o resultado da última).

-- 1) PROCESSOS TRANSFERIDOS PARA O VAREJO (origem: sv_previsoes)
update previsoes p
set transferencia = jsonb_build_object('de', 'sem_venda', 'em', l.created_at, 'por', coalesce((select nullif(u.nome, '') from user_roles u where u.email = l.user_email limit 1), l.user_email), 'motivo', l.motivo)
from log_alteracoes l
where l.tabela = 'sv_previsoes' and l.acao = 'exclusao'
  and l.descricao like '%transferido para o Varejo%'
  and p.id = substring(l.descricao from 'novo id ([^ )]+)')
  and p.transferencia is null;

-- 2) PROCESSOS TRANSFERIDOS PARA O SEM VENDA (origem: previsoes)
update sv_previsoes s
set transferencia = jsonb_build_object('de', 'varejo', 'em', l.created_at, 'por', coalesce((select nullif(u.nome, '') from user_roles u where u.email = l.user_email limit 1), l.user_email), 'motivo', l.motivo)
from log_alteracoes l
where l.tabela = 'previsoes' and l.acao = 'exclusao'
  and l.descricao like '%transferido para o Sem Venda%'
  and s.id = substring(l.descricao from 'novo id ([^ )]+)')
  and s.transferencia is null;

-- 2b) Aviso que já estava gravado com e-mail: troca pelo nome do usuário (quem não tem nome cadastrado fica com o e-mail)
update previsoes p set transferencia = jsonb_set(p.transferencia, '{por}', to_jsonb(u.nome))
from user_roles u
where p.transferencia->>'por' = u.email and nullif(u.nome, '') is not null;

update sv_previsoes p set transferencia = jsonb_set(p.transferencia, '{por}', to_jsonb(u.nome))
from user_roles u
where p.transferencia->>'por' = u.email and nullif(u.nome, '') is not null;

-- 3) CONFERE: quais processos agora têm o aviso
select 'varejo' as sistema, numero_processo, transferencia from previsoes where transferencia is not null
union all
select 'sem venda', numero_processo, transferencia from sv_previsoes where transferencia is not null
order by 1, 2;
