-- CRM: papel ADMINISTRADOR.
--
-- Quarto papel do CRM (ao lado de executivo, financeiro e gestão), marcado à mão em Administração > Editar acesso > Atacado e
-- Encomenda, para qualquer pessoa. O Administrador faz TUDO o que a gestão faz e mais duas coisas:
--   * lança, corrige e exclui o faturamento e a comissão do representante (hoje só o papel financeiro faz);
--   * registra ligação em QUALQUER cliente das duas carteiras (hoje só o executivo dono do cliente, ou a gestão com carteira
--     própria nos clientes dela). A ligação fica no nome de quem registrou (executivo_user_id = a própria pessoa).
-- Também tem a chave "Carteira própria", igual à gestão.
--
-- Como funciona por dentro: o valor guardado em user_roles.crm_papel é 'admin', mas current_user_crm_papel() devolve 'gestao'
-- para ele. Assim TODAS as políticas e funções que já aceitam a gestão (leitura de tudo, redistribuir carteira, kanban,
-- metas, dashboard, fornecedores...) passam a valer sem mexer em nenhuma. O que é extra usa current_user_crm_admin().
--
--   1) a regra de papéis aceita 'admin';
--   2) current_user_crm_papel() (admin conta como gestão) e a função nova current_user_crm_admin();
--   3) política de INSERT de crm_ligacoes: o Administrador registra em qualquer cliente que exista na carteira;
--   4) funções do faturamento e da comissão do representante: aceitam o financeiro OU o Administrador;
--   5) funções que listam quem pode ser responsável por um cliente (gestão com carteira própria): o Administrador com a
--      chave ligada também aparece.
--
-- Itens 4 e 5 trocam só um trecho do texto da função VIVA no banco (que pode ser diferente dos arquivos do repositório). Se o
-- texto não for o esperado, o script PARA com erro e não altera aquela função. Pode rodar de novo sem estragar nada.
--
-- ORDEM: rode ANTES de publicar o site novo (crm.js v53, crm-ligacoes.js v12, crm-faturamento.js v7, usuarios.js v22). Pré-requisitos: crm_nucleo, crm_gestao_carteira_propria,
-- crm_faturamento (e correção), crm_representante_painel. Rode o script INTEIRO no SQL Editor do Supabase (ele mostra só o
-- resultado da última consulta, que é a conferência).

-- ---------------------------------------------------------------- 1) a regra de papéis aceita 'admin'
do $$
declare c record;
begin
  -- apaga a(s) regra(s) antiga(s) que listam os papéis (o nome oficial é user_roles_crm_papel_check, mas pega qualquer uma)
  for c in
    select conname from pg_constraint
    where conrelid = 'public.user_roles'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%crm_papel%' and pg_get_constraintdef(oid) like '%gestao%'
  loop
    execute format('alter table user_roles drop constraint %I', c.conname);
  end loop;
  alter table user_roles add constraint user_roles_crm_papel_check
    check (crm_papel is null or crm_papel in ('executivo', 'financeiro', 'gestao', 'admin'));
end $$;

-- ---------------------------------------------------------------- 2) papel efetivo e função do Administrador
-- admin (e o administrador geral sem papel marcado) contam como gestão; um papel marcado no cadastro do administrador geral
-- (ex.: executivo, para testar) continua valendo.
create or replace function current_user_crm_papel()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(crm_papel, 'admin'), case when is_admin or crm_papel = 'admin' then 'gestao' end)
  from user_roles where user_id = auth.uid();
$$;

-- a pessoa logada tem o papel Administrador do CRM marcado?
create or replace function current_user_crm_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select crm_papel = 'admin' from user_roles where user_id = auth.uid()), false);
$$;

grant execute on function current_user_crm_papel() to authenticated;
grant execute on function current_user_crm_admin() to authenticated;

-- ---------------------------------------------------------------- 3) ligação em qualquer cliente
-- Executivo: só nos clientes dele. Gestão com carteira própria: só nos clientes dela. Administrador: em qualquer cliente que
-- exista na carteira (a ligação sempre fica no nome de quem registrou).
drop policy if exists crm_ligacoes_insert on crm_ligacoes;
create policy crm_ligacoes_insert on crm_ligacoes for insert to authenticated
  with check (
    crm_pode_escrever()
    and executivo_user_id = auth.uid()
    and exists (
      select 1 from crm_carteira c
      where c.sistema = crm_ligacoes.sistema and c.cliente = crm_ligacoes.cliente
        and (current_user_crm_admin() or c.executivo_user_id = auth.uid())
    )
    and (current_user_crm_admin() or current_user_crm_papel() = 'executivo' or current_user_crm_gestao_com_carteira())
  );

-- ---------------------------------------------------------------- 4) e 5) troca de trechos nas funções vivas
do $$
declare
  f record;
  v_def text;
  v_novo text;
  v_trocas text[][] := array[
    -- [descrição, trecho antigo, trecho novo, marca de "já ajustado"]
    ['faturamento e comissão: financeiro OU Administrador',
     'current_user_crm_papel() is distinct from ''financeiro''',
     '(current_user_crm_papel() is distinct from ''financeiro'' and not current_user_crm_admin())',
     'not current_user_crm_admin()'],
    ['gestão com carteira própria: inclui o Administrador',
     'coalesce(u.crm_papel, case when u.is_admin then ''gestao'' end)',
     'coalesce(nullif(u.crm_papel, ''admin''), case when u.is_admin or u.crm_papel = ''admin'' then ''gestao'' end)',
     'nullif(u.crm_papel, ''admin'')']
  ];
  i int;
begin
  for i in 1 .. array_length(v_trocas, 1) loop
    -- procura no código-fonte (prosrc) de todas as funções do schema public; só as que têm o trecho são tocadas
    for f in select p.oid from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
             where ns.nspname = 'public' and p.prokind = 'f' and position(v_trocas[i][2] in p.prosrc) > 0
    loop
      v_def := pg_get_functiondef(f.oid);
      -- rodou antes: o trecho novo também contém o antigo, então a marca evita trocar duas vezes
      if position(v_trocas[i][4] in v_def) > 0 then
        raise notice '%: % já estava ajustada', v_trocas[i][1], f.oid::regprocedure;
        continue;
      end if;
      v_novo := replace(v_def, v_trocas[i][2], v_trocas[i][3]);
      if v_novo = v_def then
        raise exception 'Não consegui ajustar % (%). Nada foi alterado nessa função.', f.oid::regprocedure, v_trocas[i][1];
      end if;
      execute v_novo;
      raise notice '%: % ajustada', v_trocas[i][1], f.oid::regprocedure;
    end loop;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------- confere (rode o script inteiro: mostra só esta consulta)
-- tudo deve vir true
select
  (select pg_get_constraintdef(oid) like '%''admin''%' from pg_constraint
     where conrelid = 'public.user_roles'::regclass and conname = 'user_roles_crm_papel_check') as regra_aceita_admin,
  (select count(*) = 1 from pg_proc where proname = 'current_user_crm_admin') as funcao_nova,
  (select position('nullif(crm_papel, ''admin'')' in prosrc) > 0 from pg_proc where proname = 'current_user_crm_papel') as papel_efetivo,
  (select count(*) = 1 from pg_policies where tablename = 'crm_ligacoes' and policyname = 'crm_ligacoes_insert'
     and with_check like '%current_user_crm_admin%') as politica_ligacao,
  -- as 4 funções que só o financeiro lançava (salvar, corrigir e excluir lançamento; comissão do representante): todas aceitam o Administrador
  (select count(distinct proname) = 4 from pg_proc
     where proname in ('crm_salvar_lancamento', 'crm_atualizar_lancamento', 'crm_excluir_lancamento', 'crm_salvar_comissao_representante')
       and position('not current_user_crm_admin()' in prosrc) > 0) as funcoes_faturamento,
  (select count(*) = 0 from pg_proc
     where prokind = 'f' and position('current_user_crm_papel() is distinct from ''financeiro''' in prosrc) > 0
       and position('not current_user_crm_admin()' in prosrc) = 0) as nenhuma_so_financeiro,
  -- nenhuma função ficou com a versão antiga da lista de responsáveis
  (select count(*) = 0 from pg_proc
     where prokind = 'f' and position('coalesce(u.crm_papel, case when u.is_admin then ''gestao'' end)' in prosrc) > 0) as responsaveis_ajustados;
