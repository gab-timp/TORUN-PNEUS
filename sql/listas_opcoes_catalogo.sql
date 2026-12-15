-- Listas editáveis do Catálogo: regiões (lista = 'catalogo_regiao') e condições de pagamento (lista = 'catalogo_condicao'),
-- na mesma tabela listas_opcoes dos status do Estoque Previsto (Administração > Listas e opções).
--
-- REGIÕES: cada região diz em quais tabelas de preço aparece, em extra.tabelas = ["NORMAL", "INDUSTRIA"]
-- (NORMAL = Consumo, Frota e Revenda). Os valores iniciais são exatamente o que o código tinha:
--   tabelas normais: SC, RS, PR, MG, MT      Indústria: SC, RS, PR, SP, MG      filtros: a união (SC, RS, PR, SP, MG, MT)
-- CONDIÇÕES: A VISTA, 30 DIAS, 2X, 3X, 4X. A VISTA é FIXA (o código a usa como condição padrão): não renomeia, não desativa,
-- não sai do topo (ordem 0). As outras são livres.
-- Nada é apagado: desativar esconde a região/condição das grades e dos seletores, e os preços continuam guardados.
--
-- RENOMEAR muda o texto em produtos_precos (regiao / condicao_pagamento) e na lista, numa transação só, com prévia
-- (p_confirmar = false só conta). Pedidos e propostas antigos (entregas.tabela_preco_regiao / tabela_preco_condicao) NÃO
-- são tocados: ficam como histórico da tabela usada na época (mesma regra das trocas SC/RS e 2X/3X). A função só LÊ entregas, para contar.
--
-- Depende de sql/listas_opcoes.sql (a tabela e as políticas). Rode ANTES do deploy do site.
-- É aditivo: o site antigo ignora tudo isto, e o site novo funciona sem estas linhas (usa as listas padrão do código).
--
-- ATENÇÃO: renomear faz UPDATE em produtos_precos. Antes de usar o botão Renomear, confira se há gatilhos nessa tabela
-- (consulta no chat desta mudança). Adicionar, reordenar, desativar e marcar tabela não mexem em nenhum preço.

-- 1) o CHECK de maiúsculas passa a valer também para as listas novas
alter table listas_opcoes drop constraint if exists listas_opcoes_status_caixa_alta_chk;
alter table listas_opcoes drop constraint if exists listas_opcoes_caixa_alta_chk;
alter table listas_opcoes add constraint listas_opcoes_caixa_alta_chk
  check (lista not in ('previsto_status', 'catalogo_regiao', 'catalogo_condicao') or valor = upper(valor));

-- uma região sempre diz em quais tabelas aparece (lista, possivelmente vazia, só com NORMAL e/ou INDUSTRIA)
alter table listas_opcoes drop constraint if exists listas_opcoes_regiao_tabelas_chk;
alter table listas_opcoes add constraint listas_opcoes_regiao_tabelas_chk
  check (lista <> 'catalogo_regiao'
         or coalesce(jsonb_typeof(extra -> 'tabelas') = 'array' and (extra -> 'tabelas') <@ '["NORMAL", "INDUSTRIA"]'::jsonb, false));

-- 2) a tela marca/desmarca as tabelas de uma região (coluna extra); o nome continua só pela função de renomear
grant update (extra) on listas_opcoes to authenticated;

-- 3) valores iniciais = o que o código tinha
insert into listas_opcoes (lista, valor, ordem, cor, fixo, extra) values
  ('catalogo_regiao', 'SC', 10, null, false, '{"tabelas": ["NORMAL", "INDUSTRIA"]}'),
  ('catalogo_regiao', 'RS', 20, null, false, '{"tabelas": ["NORMAL", "INDUSTRIA"]}'),
  ('catalogo_regiao', 'PR', 30, null, false, '{"tabelas": ["NORMAL", "INDUSTRIA"]}'),
  ('catalogo_regiao', 'SP', 40, null, false, '{"tabelas": ["INDUSTRIA"]}'),
  ('catalogo_regiao', 'MG', 50, null, false, '{"tabelas": ["NORMAL", "INDUSTRIA"]}'),
  ('catalogo_regiao', 'MT', 60, null, false, '{"tabelas": ["NORMAL"]}'),
  ('catalogo_condicao', 'A VISTA', 0, null, true, '{}'),
  ('catalogo_condicao', '30 DIAS', 10, null, false, '{}'),
  ('catalogo_condicao', '2X', 20, null, false, '{}'),
  ('catalogo_condicao', '3X', 30, null, false, '{}'),
  ('catalogo_condicao', '4X', 40, null, false, '{}')
on conflict (lista, valor) do nothing;

-- 4) ordem de qualquer lista: a ordem do array vira a ordem (10, 20, 30...). Os itens fixos não mudam de lugar.
create or replace function reordenar_lista_opcoes(p_lista text, p_valores text[])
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
  where o.lista = p_lista and o.valor = t.valor and not o.fixo;
end;
$$;

-- 5) quantos preços e pedidos usam cada região e cada condição (coluna "Em uso" da tela)
create or replace function catalogo_em_uso()
returns table (tipo text, valor text, precos bigint, pedidos bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador.';
  end if;
  return query
    select 'regiao'::text, r.nome::text, coalesce(p.n, 0), coalesce(e.n, 0)
    from (select regiao as nome from produtos_precos union select tabela_preco_regiao from entregas where tabela_preco_regiao is not null) r
    left join (select regiao as nome, count(*) as n from produtos_precos group by regiao) p on p.nome = r.nome
    left join (select tabela_preco_regiao as nome, count(*) as n from entregas group by tabela_preco_regiao) e on e.nome = r.nome
    union all
    select 'condicao'::text, c.nome::text, coalesce(p.n, 0), coalesce(e.n, 0)
    from (select condicao_pagamento as nome from produtos_precos union select tabela_preco_condicao from entregas where tabela_preco_condicao is not null) c
    left join (select condicao_pagamento as nome, count(*) as n from produtos_precos group by condicao_pagamento) p on p.nome = c.nome
    left join (select tabela_preco_condicao as nome, count(*) as n from entregas group by tabela_preco_condicao) e on e.nome = c.nome;
end;
$$;

-- 6) renomear região ou condição, com prévia. p_confirmar = false: só devolve as contagens e não grava nada.
--    p_confirmar = true: troca o nome nos preços do catálogo e na lista, tudo em uma transação.
create or replace function renomear_item_catalogo(p_lista text, p_de text, p_para text, p_confirmar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_de text := btrim(coalesce(p_de, ''));
  v_para text := upper(btrim(coalesce(p_para, '')));
  v_fixo boolean;
  v_prec bigint;
  v_ped bigint;
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador pode renomear.';
  end if;
  if p_lista not in ('catalogo_regiao', 'catalogo_condicao') then
    raise exception 'Lista inválida.';
  end if;

  select fixo into v_fixo from listas_opcoes where lista = p_lista and valor = v_de;
  if not found then
    raise exception '"%" não está na lista.', v_de;
  end if;
  if v_fixo then
    raise exception '% é fixo e não pode ser renomeado.', v_de;
  end if;
  if v_para = '' or char_length(v_para) > 60 then
    raise exception 'Digite um nome de até 60 caracteres.';
  end if;
  if v_para = v_de then
    raise exception 'O nome novo é igual ao atual.';
  end if;
  if exists (select 1 from listas_opcoes where lista = p_lista and valor = v_para) then
    raise exception 'Já existe "%" na lista.', v_para;
  end if;

  if p_lista = 'catalogo_regiao' then
    -- preços soltos (fora da lista) com o nome novo se misturariam com os da região renomeada
    if exists (select 1 from produtos_precos where regiao = v_para) then
      raise exception 'Já existem preços cadastrados com o nome "%". Escolha outro nome.', v_para;
    end if;
    select count(*) into v_prec from produtos_precos where regiao = v_de;
    select count(*) into v_ped from entregas where tabela_preco_regiao = v_de;
    if p_confirmar then
      update produtos_precos set regiao = v_para where regiao = v_de;
    end if;
  else
    if exists (select 1 from produtos_precos where condicao_pagamento = v_para) then
      raise exception 'Já existem preços cadastrados com o nome "%". Escolha outro nome.', v_para;
    end if;
    select count(*) into v_prec from produtos_precos where condicao_pagamento = v_de;
    select count(*) into v_ped from entregas where tabela_preco_condicao = v_de;
    if p_confirmar then
      update produtos_precos set condicao_pagamento = v_para where condicao_pagamento = v_de;
    end if;
  end if;

  if p_confirmar then
    update listas_opcoes set valor = v_para where lista = p_lista and valor = v_de;
  end if;

  return jsonb_build_object('de', v_de, 'para', v_para, 'precos', v_prec, 'pedidos', v_ped, 'aplicado', p_confirmar);
end;
$$;

-- Conferência: 6 regiões e 5 condições, com A VISTA fixa.
select lista, valor, ordem, ativo, fixo, extra -> 'tabelas' as tabelas
from listas_opcoes
where lista in ('catalogo_regiao', 'catalogo_condicao')
order by lista, ordem;
