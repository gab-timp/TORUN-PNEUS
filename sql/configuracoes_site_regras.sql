-- Regras e limites editáveis em Administração > Configurações do site:
--   * faixa de atenção do Sem Venda (hoje fixa em 100 un. acima do limite de estoque baixo),
--   * formas de pagamento que dispensam análise de crédito (hoje fixas em PIX e DINHEIRO),
--   * por quantas horas o cliente aparece como "novo" (hoje fixo em 24).
-- Os padrões abaixo são exatamente os valores que o código usava, então nada muda até alguém editar.
-- E o histórico de quem mudou cada ajuste, de quanto para quanto (tabela configuracoes_site_historico + gatilho).
--
-- Depende de configuracoes_site.sql, configuracoes_site_sv_limite.sql e user_roles_admin_settings.sql
-- (current_user_is_admin). Rode no SQL Editor do Supabase ANTES do deploy do site. É aditivo e seguro:
-- o site antigo continua funcionando com as colunas novas, e o site novo funciona sem elas (só não grava os ajustes novos).

alter table configuracoes_site add column if not exists sv_estoque_atencao_margem integer not null default 100;
alter table configuracoes_site add column if not exists cliente_novo_horas integer not null default 24;
alter table configuracoes_site add column if not exists formas_sem_analise_credito text[] not null default array['PIX', 'DINHEIRO'];

alter table configuracoes_site drop constraint if exists configuracoes_site_regras_chk;
alter table configuracoes_site add constraint configuracoes_site_regras_chk
  check (sv_estoque_atencao_margem >= 0 and cliente_novo_horas between 1 and 720);

-- Histórico: uma linha por campo que mudou. Só o gatilho escreve; só administrador lê.
create table if not exists configuracoes_site_historico (
  id bigserial primary key,
  campo text not null,
  de text,
  para text,
  alterado_por uuid,
  alterado_em timestamptz not null default now()
);

create index if not exists configuracoes_site_historico_em_idx on configuracoes_site_historico (alterado_em desc);

alter table configuracoes_site_historico enable row level security;

drop policy if exists "admin le historico da config do site" on configuracoes_site_historico;
create policy "admin le historico da config do site" on configuracoes_site_historico for select
  using (current_user_is_admin());

-- Compara linha antiga e nova coluna a coluna, então uma coluna criada no futuro já entra no histórico sozinha.
create or replace function configuracoes_site_registra_historico() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  k text;
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
begin
  for k in select jsonb_object_keys(v_new) loop
    if k <> 'id' and (v_old -> k) is distinct from (v_new -> k) then
      insert into configuracoes_site_historico (campo, de, para, alterado_por)
      values (k, v_old ->> k, v_new ->> k, auth.uid());
    end if;
  end loop;
  return null;
end;
$$;

drop trigger if exists configuracoes_site_historico_trg on configuracoes_site;
create trigger configuracoes_site_historico_trg
  after update on configuracoes_site
  for each row execute function configuracoes_site_registra_historico();

select * from configuracoes_site;
