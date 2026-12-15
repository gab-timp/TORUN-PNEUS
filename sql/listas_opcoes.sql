-- Listas e opções editáveis em Administração > Listas e opções. Primeira lista: status do Estoque Previsto
-- (lista = 'previsto_status'), UMA lista só para o Varejo, o Sem Venda e o portal do representante.
--
-- Os status de chegada (FINALIZADO e FATURADO) são FIXOS: o banco usa esses nomes no estoque do Sem Venda, na trava
-- de saldo e na transferência de processo. Eles ficam no fim da lista e não podem ser renomeados, desativados nem
-- reordenados. FATURADO só existe no Sem Venda (extra.soSemVenda). Os demais status ("a caminho") são livres.
-- Os valores iniciais abaixo são exatamente a lista que o código tinha, então nada muda até alguém editar.
--
-- Depende de user_roles_admin_settings.sql (current_user_is_admin). Rode no SQL Editor do Supabase ANTES do deploy do site.
-- É aditivo e seguro: o site antigo ignora a tabela, e o site novo funciona sem ela (usa a lista padrão do código).
--
-- ATENÇÃO: renomear_previsto_status() faz UPDATE em previsoes e sv_previsoes. Antes de usar a tela de renomear,
-- confira se há gatilhos nessas tabelas que reajam a mudança de status (a consulta que lista os gatilhos está no
-- chat desta mudança). Adicionar, desativar, reordenar e trocar a cor não mexem em nenhum processo.

create table if not exists listas_opcoes (
  id uuid primary key default gen_random_uuid(),
  lista text not null,
  valor text not null,
  ordem integer not null default 0,
  ativo boolean not null default true,
  cor text,
  fixo boolean not null default false,
  extra jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint listas_opcoes_unica unique (lista, valor),
  constraint listas_opcoes_valor_chk check (valor = btrim(valor) and valor <> '' and char_length(valor) <= 60),
  constraint listas_opcoes_status_caixa_alta_chk check (lista <> 'previsto_status' or valor = upper(valor)),
  constraint listas_opcoes_fixo_ativo_chk check (not fixo or ativo)
);

create index if not exists listas_opcoes_lista_idx on listas_opcoes (lista, ordem);

alter table listas_opcoes enable row level security;

-- todo mundo logado lê (o portal do representante também monta o kanban com esta lista)
drop policy if exists "autenticado le listas" on listas_opcoes;
create policy "autenticado le listas" on listas_opcoes for select
  using (auth.role() = 'authenticated');

-- só administrador cria e muda, e nunca um item fixo. Sem política de DELETE: nada é apagado, só desativado.
drop policy if exists "admin cria opcao de lista" on listas_opcoes;
create policy "admin cria opcao de lista" on listas_opcoes for insert
  with check (current_user_is_admin() and not fixo);

drop policy if exists "admin atualiza opcao de lista" on listas_opcoes;
create policy "admin atualiza opcao de lista" on listas_opcoes for update
  using (current_user_is_admin() and not fixo)
  with check (current_user_is_admin() and not fixo);

-- pela API só dá para mudar a ordem, o ativo e a cor. O nome (valor) só muda pela função renomear_previsto_status,
-- que troca o nome dos processos junto. Assim a lista e os processos nunca ficam em desacordo.
revoke update on listas_opcoes from authenticated, anon;
grant update (ordem, ativo, cor) on listas_opcoes to authenticated;

insert into listas_opcoes (lista, valor, ordem, cor, fixo, extra) values
  ('previsto_status', 'AGUARDANDO PRONTIDÃO', 10, 'cinza', false, '{}'),
  ('previsto_status', 'AGUARDANDO EMBARQUE', 20, 'laranja', false, '{}'),
  ('previsto_status', 'PROCESSO EM AGUA', 30, 'azul', false, '{}'),
  ('previsto_status', 'AGUARDANDO PRESENÇA', 40, 'rosa', false, '{}'),
  ('previsto_status', 'PRESENCIADO', 50, 'roxo', false, '{}'),
  ('previsto_status', 'NACIONALIZADO, AG RETIRADA DO PORTO', 60, 'ambar', false, '{}'),
  ('previsto_status', 'FINALIZADO', 900, 'verde', true, '{}'),
  ('previsto_status', 'FATURADO', 910, 'teal', true, '{"soSemVenda": true}')
on conflict (lista, valor) do nothing;

-- Quantos processos usam cada status hoje (Varejo e Sem Venda). A tela mostra na coluna "Em uso" e decide se um
-- status desativado ainda precisa aparecer como coluna.
create or replace function previsto_status_em_uso()
returns table (valor text, varejo bigint, sem_venda bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador.';
  end if;
  return query
    select s.status::text, coalesce(v.n, 0), coalesce(sv.n, 0)
    from (select status from previsoes union select status from sv_previsoes) s
    left join (select status, count(*) as n from previsoes group by status) v on v.status = s.status
    left join (select status, count(*) as n from sv_previsoes group by status) sv on sv.status = s.status;
end;
$$;

-- Renomeia um status "a caminho" e atualiza os processos que usam o nome antigo, nos dois sistemas, de uma vez só.
-- p_confirmar = false: só devolve a PRÉVIA (quantos processos mudariam) e não grava nada.
-- p_confirmar = true: grava. Tudo em uma transação: se algo falhar, nada muda.
create or replace function renomear_previsto_status(p_de text, p_para text, p_confirmar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_de text := btrim(coalesce(p_de, ''));
  v_para text := upper(btrim(coalesce(p_para, '')));
  v_fixo boolean;
  v_var bigint;
  v_sv bigint;
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador pode renomear status.';
  end if;

  select fixo into v_fixo from listas_opcoes where lista = 'previsto_status' and valor = v_de;
  if not found then
    raise exception 'O status "%" não está na lista.', v_de;
  end if;
  if v_fixo then
    raise exception 'O status % é fixo e não pode ser renomeado.', v_de;
  end if;
  if v_para = '' or char_length(v_para) > 60 then
    raise exception 'Digite um nome de até 60 caracteres.';
  end if;
  if v_para = v_de then
    raise exception 'O nome novo é igual ao atual.';
  end if;
  if exists (select 1 from listas_opcoes where lista = 'previsto_status' and valor = v_para) then
    raise exception 'Já existe um status chamado "%".', v_para;
  end if;

  select count(*) into v_var from previsoes where status = v_de;
  select count(*) into v_sv from sv_previsoes where status = v_de;

  if p_confirmar then
    update previsoes set status = v_para where status = v_de;
    update sv_previsoes set status = v_para where status = v_de;
    update listas_opcoes set valor = v_para where lista = 'previsto_status' and valor = v_de;
  end if;

  return jsonb_build_object('de', v_de, 'para', v_para, 'varejo', v_var, 'sem_venda', v_sv, 'aplicado', p_confirmar);
end;
$$;

-- Grava a ordem dos status "a caminho" (a ordem do array vira a ordem das colunas). Os fixos continuam no fim.
create or replace function reordenar_previsto_status(p_valores text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador.';
  end if;
  update listas_opcoes o
  set ordem = t.pos * 10
  from unnest(p_valores) with ordinality as t(valor, pos)
  where o.lista = 'previsto_status' and o.valor = t.valor and not o.fixo;
end;
$$;

select lista, valor, ordem, ativo, cor, fixo from listas_opcoes where lista = 'previsto_status' order by ordem;
