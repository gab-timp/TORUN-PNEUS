-- Limite de estoque baixo do SEM VENDA, separado do limite do Varejo (configuracoes_site.estoque_baixo_limite).
-- Antes o Sem Venda usava 300 fixo no código; o padrão continua 300, então nada muda até o administrador mexer
-- em Administração > Configurações do site.
--
-- Ordem: rode este SQL ANTES do deploy. Se o site novo chegar primeiro, nada quebra: o campo só grava quando a
-- coluna existe (e a tela avisa se alguém tentar mudar sem ela).
--
-- Rode no SQL Editor do Supabase. Um bloco só.

alter table configuracoes_site
  add column if not exists sv_estoque_baixo_limite integer not null default 300;

alter table configuracoes_site drop constraint if exists configuracoes_site_sv_limite_nao_negativo;
alter table configuracoes_site
  add constraint configuracoes_site_sv_limite_nao_negativo check (sv_estoque_baixo_limite >= 0);

select estoque_baixo_limite as varejo, sv_estoque_baixo_limite as sem_venda from configuracoes_site;
