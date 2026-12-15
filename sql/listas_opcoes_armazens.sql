-- Lista editável de ARMAZÉNS do Sem Venda (lista = 'armazem' em listas_opcoes), em Administração > Listas e opções.
--
-- Os valores iniciais são exatamente o que o código tinha: Nguedes, RF, ZF, Multilog. O nome é gravado do jeito que for digitado
-- (Nguedes e Multilog continuam em maiúscula e minúscula; nada existente muda). Para não repetir um nome que difira só por
-- maiúscula (zf quando já existe ZF), o índice abaixo compara sem diferenciar maiúscula.
-- Nada é apagado: desativar tira o armazém de processo novo, reserva nova e transferência para dentro dele; ele continua nos filtros
-- e como origem enquanto houver estoque (o sistema já tratava assim um armazém que não está na lista).
--
-- RENOMEAR (renomear_armazem) troca o texto, numa transação só, em: sv_previsoes.armazem, sv_reservas.armazem, no histórico de
-- transferências de estoque (transferencias_estoque.itens[].armazem, que o botão Desfazer usa para devolver o estoque) e na lista.
-- Com p_confirmar = false só conta (prévia) e não grava nada. Nada é apagado nem criado.
--
-- ATENÇÃO: renomear faz UPDATE em sv_previsoes e sv_reservas, que têm gatilhos (a trava de saldo confere de novo cada reserva
-- direta que muda de armazém). Se algum armazém já estiver com mais reservas do que estoque, o renomear é recusado com a
-- mensagem "Sem saldo disponível..." e nada é alterado. Antes de usar o botão Renomear, confira os gatilhos dessas tabelas
-- (consulta no chat desta mudança). Adicionar, reordenar e desativar não mexem em nenhum dado.
--
-- Depende de sql/listas_opcoes.sql (a tabela e as políticas) e de sql/listas_opcoes_catalogo.sql (reordenar_lista_opcoes).
-- Rode ANTES do deploy do site. É aditivo: o site antigo ignora tudo isto, e o site novo funciona sem estas linhas (usa os
-- quatro armazéns de sempre). Rode o script INTEIRO no SQL Editor do Supabase.

-- 1) não repetir um nome que difira só por maiúscula, dentro de cada lista
create unique index if not exists listas_opcoes_lista_valor_ci_idx on listas_opcoes (lista, lower(valor));

-- 2) valores iniciais = o que o código tinha (sem mudar a maiúscula de nenhum)
insert into listas_opcoes (lista, valor, ordem, cor, fixo, extra) values
  ('armazem', 'Nguedes', 10, null, false, '{}'),
  ('armazem', 'RF', 20, null, false, '{}'),
  ('armazem', 'ZF', 30, null, false, '{}'),
  ('armazem', 'Multilog', 40, null, false, '{}')
on conflict (lista, valor) do nothing;

-- 3) quantos processos, reservas e transferências usam cada nome de armazém (coluna "Em uso" da tela). Só lê.
create or replace function armazem_em_uso()
returns table (valor text, processos bigint, reservas bigint, transferencias bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hist text;
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador.';
  end if;
  -- o histórico de transferências de estoque pode não existir ainda neste banco
  v_hist := case when to_regclass('public.transferencias_estoque') is not null
    then 'select e->>''armazem'' as nome, count(distinct t.id) as qtd from transferencias_estoque t, jsonb_array_elements(t.itens) e where coalesce(btrim(e->>''armazem''), '''') <> '''' group by 1'
    else 'select null::text as nome, 0::bigint as qtd where false' end;
  return query execute format($f$
    select u.nome::text, coalesce(p.qtd, 0), coalesce(r.qtd, 0), coalesce(t.qtd, 0)
    from (select armazem as nome from sv_previsoes where coalesce(btrim(armazem), '') <> ''
          union select armazem from sv_reservas where coalesce(btrim(armazem), '') <> ''
          union select nome from (%1$s) h) u
    left join (select armazem as nome, count(*) as qtd from sv_previsoes group by armazem) p on p.nome = u.nome
    left join (select armazem as nome, count(*) as qtd from sv_reservas group by armazem) r on r.nome = u.nome
    left join (%1$s) t on t.nome = u.nome
  $f$, v_hist);
end;
$$;

-- 4) renomear armazém, com prévia. p_confirmar = false: só devolve as contagens e não grava nada.
--    p_confirmar = true: troca o nome nos processos, nas reservas, no histórico de transferências e na lista (uma transação).
create or replace function renomear_armazem(p_de text, p_para text, p_confirmar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_de text := btrim(coalesce(p_de, ''));
  v_para text := regexp_replace(btrim(coalesce(p_para, '')), '\s+', ' ', 'g');
  v_tem_hist boolean := to_regclass('public.transferencias_estoque') is not null;
  v_proc bigint;
  v_res bigint;
  v_tr bigint := 0;
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador pode renomear.';
  end if;
  if not exists (select 1 from listas_opcoes where lista = 'armazem' and valor = v_de) then
    raise exception '"%" não está na lista de armazéns.', v_de;
  end if;
  if v_para = '' or char_length(v_para) > 60 then
    raise exception 'Digite um nome de até 60 caracteres.';
  end if;
  if v_para = v_de then
    raise exception 'O nome novo é igual ao atual.';
  end if;
  -- só a maiúscula mudando (ZF para Zf) é permitido; outro item da lista com o mesmo nome (sem diferenciar maiúscula) não
  if exists (select 1 from listas_opcoes where lista = 'armazem' and lower(valor) = lower(v_para) and valor <> v_de) then
    raise exception 'Já existe "%" na lista de armazéns.', v_para;
  end if;
  -- um armazém que só existe nos dados (fora da lista) com o nome novo se misturaria com o renomeado
  if exists (select 1 from sv_previsoes where armazem = v_para) or exists (select 1 from sv_reservas where armazem = v_para) then
    raise exception 'Já existem processos ou reservas com o armazém "%". Escolha outro nome.', v_para;
  end if;

  select count(*) into v_proc from sv_previsoes where armazem = v_de;
  select count(*) into v_res from sv_reservas where armazem = v_de;
  if v_tem_hist then
    execute 'select count(*) from transferencias_estoque t where exists (select 1 from jsonb_array_elements(t.itens) e where e->>''armazem'' = $1)'
      into v_tr using v_de;
  end if;

  if p_confirmar then
    -- os processos primeiro: a trava de saldo das reservas confere o estoque pelo nome do armazém do processo
    update sv_previsoes set armazem = v_para where armazem = v_de;
    update sv_reservas set armazem = v_para where armazem = v_de;
    if v_tem_hist then
      execute 'update transferencias_estoque t set itens = (select coalesce(jsonb_agg(case when e->>''armazem'' = $1 then jsonb_set(e, ''{armazem}'', to_jsonb($2::text)) else e end order by ord), ''[]''::jsonb) from jsonb_array_elements(t.itens) with ordinality as x(e, ord)) where exists (select 1 from jsonb_array_elements(t.itens) e where e->>''armazem'' = $1)'
        using v_de, v_para;
    end if;
    update listas_opcoes set valor = v_para where lista = 'armazem' and valor = v_de;
  end if;

  return jsonb_build_object('de', v_de, 'para', v_para, 'processos', v_proc, 'reservas', v_res, 'transferencias', v_tr, 'aplicado', p_confirmar);
end;
$$;

revoke all on function armazem_em_uso() from public, anon;
revoke all on function renomear_armazem(text, text, boolean) from public, anon;
grant execute on function armazem_em_uso() to authenticated;
grant execute on function renomear_armazem(text, text, boolean) to authenticated;

notify pgrst, 'reload schema';

-- confere: os 4 armazéns de sempre, na ordem de sempre
select lista, valor, ordem, ativo, fixo from listas_opcoes where lista = 'armazem' order by ordem;
