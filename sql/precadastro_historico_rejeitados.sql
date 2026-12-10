-- Histórico de pré-cadastros rejeitados (clientes_pendentes).
-- Antes: "Rejeitar" apagava a linha. Agora ela fica com status = 'rejeitado' e guarda o motivo, quem rejeitou e quando.
-- RODAR ESTE SQL ANTES de publicar o site novo: sem as colunas, o botão Rejeitar dá erro.
-- (o portal do representante já lê status e motivo_rejeicao; a trava de duplicado já ignora rejeitado)

alter table clientes_pendentes add column if not exists motivo_rejeicao text;
alter table clientes_pendentes add column if not exists rejeitado_por text;
alter table clientes_pendentes add column if not exists rejeitado_em timestamptz;

-- conferência: as 3 colunas têm que aparecer
select column_name from information_schema.columns
where table_name = 'clientes_pendentes' and column_name in ('motivo_rejeicao', 'rejeitado_por', 'rejeitado_em');

-- conferência: quem pode apagar linhas (o botão "Excluir do histórico" só aparece pra administrador na tela;
-- se a lista abaixo não tiver DELETE, o banco vai recusar e a tela avisa o erro)
select policyname, cmd, qual from pg_policies where tablename = 'clientes_pendentes' order by cmd;
