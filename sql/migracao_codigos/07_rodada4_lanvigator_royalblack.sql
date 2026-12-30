-- ============================================================================
-- RODADA 4 (Torun / Varejo): 5 códigos LANVIGATOR e ROYALBLACK
-- ============================================================================
-- Origem: planilha CADASTRO DE PRODUTOS.xlsx (29/12/2026).
-- Rode UM BLOCO POR VEZ, na ordem, com ninguém usando o sistema.
-- ============================================================================

-- ---------------------------------------------------------------- BLOCO A (só leitura)
-- ESPERADO: 5 linhas, medida e marca certas, e ZERO/false nas colunas
-- novo_em_uso, no_sem_venda, reservas_de_processo e transferencias.
-- Se alguma dessas vier diferente, PARE: a troca precisa de ajuste antes.
with m(antigo, novo) as (values
  ('LANV005', '200425'), ('LANV008', '200426'), ('LANV001', '200427'),
  ('ROYALDM325', '200428'), ('ROYALDM311', '200429'))
select m.antigo, m.novo, p.marca, p.medida,
  exists (select 1 from produtos x where x.codigo = m.novo)
    or exists (select 1 from sv_produtos x where x.codigo = m.novo) as novo_em_uso,
  exists (select 1 from sv_produtos x where x.codigo = m.antigo) as no_sem_venda,
  (select count(*) from previsoes_reservas r where r.codigo = m.antigo) as reservas_de_processo,
  (select count(*) from transferencias_estoque t, jsonb_array_elements(t.itens) i
    where i ->> 'codigo' = m.antigo) as transferencias
from m left join produtos p on p.codigo = m.antigo
order by m.novo;

-- ---------------------------------------------------------------- BLOCO B (cópia de segurança)
-- Nomes "bkp_migcod2_" para não mexer nas cópias da troca de 16/11.
create table bkp_migcod2_produtos        as table produtos;
create table bkp_migcod2_produtos_precos as table produtos_precos;
create table bkp_migcod2_movimentos      as table movimentos;
create table bkp_migcod2_entregas        as table entregas;
create table bkp_migcod2_previsoes       as table previsoes;
create table bkp_migcod2_log_alteracoes  as table log_alteracoes;
create table bkp_migcod2_notificacoes    as table notificacoes;
alter table bkp_migcod2_produtos        enable row level security;
alter table bkp_migcod2_produtos_precos enable row level security;
alter table bkp_migcod2_movimentos      enable row level security;
alter table bkp_migcod2_entregas        enable row level security;
alter table bkp_migcod2_previsoes       enable row level security;
alter table bkp_migcod2_log_alteracoes  enable row level security;
alter table bkp_migcod2_notificacoes    enable row level security;

-- ---------------------------------------------------------------- BLOCO C (preenche o mapa; rode os dois comandos juntos)
delete from migracao_codigos_mapa where sistema = 'torun';
insert into migracao_codigos_mapa (sistema, antigo, novo) values
  ('torun', 'LANV005', '200425'),
  ('torun', 'LANV008', '200426'),
  ('torun', 'LANV001', '200427'),
  ('torun', 'ROYALDM325', '200428'),
  ('torun', 'ROYALDM311', '200429');

-- ---------------------------------------------------------------- DEPOIS
-- 04_migracao_torun.sql inteiro em ENSAIO -> trocar para REAL -> 05_verificacao.sql
-- blocos 1, 5 e 6 (o bloco 3 compara com a cópia de 16/11: não serve aqui; o motor
-- já confere o saldo de cada produto e desfaz tudo se algum mudar).
