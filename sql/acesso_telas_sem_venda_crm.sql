-- Telas liberadas por pessoa no Sem Venda e no CRM (Atacado e Encomenda).
--
-- user_roles.telas_sem_venda e user_roles.telas_crm: lista das telas que a pessoa pode abrir naquele sistema.
-- NULO = todas as telas (é o que todo mundo que já existe continua tendo: nada muda até alguém desmarcar uma tela em
-- Administração > Usuários > Editar acesso). Administrador sempre vê tudo.
--
-- No CRM a lista só ESCONDE telas que o papel (Executivo, Financeiro, Gestão) já permitiria; não dá acesso a nada novo.
-- O bloqueio é no site (menu e telas); as tabelas no banco não mudam.
--
-- ORDEM: pode rodar antes ou depois de publicar o site: sem a coluna a tela esconde a escolha e todo mundo segue como hoje.
-- Rode o script INTEIRO no SQL Editor do Supabase.

alter table user_roles add column if not exists telas_sem_venda text[];
alter table user_roles add column if not exists telas_crm text[];

notify pgrst, 'reload schema';

select
  (select count(*) = 2 from information_schema.columns where table_name = 'user_roles' and column_name in ('telas_sem_venda', 'telas_crm')) as colunas,
  (select count(*) from user_roles where telas_sem_venda is not null or telas_crm is not null) as com_restricao;
