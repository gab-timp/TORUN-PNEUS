-- TIPO DO IMÓVEL DO CLIENTE (18/12/2026) -- substitui o "tipo de logradouro" do sql/cliente_endereco_numero_tipo.sql.
-- O campo "Tipo" do endereço passa a ser o tipo do imóvel: Casa, Apartamento, Galpão, Comercial, Loja, Sala comercial,
-- Terreno, Chácara, Sítio, Outro (opcional). O número continua em numero_endereco e o endereço volta a levar a via inteira
-- ("Rua Sete de Setembro - Centro"). A coluna tipo_logradouro deixa de ser usada pelo site (fica no banco, sem problema).
--
-- RODE EM BLOCOS, UM POR VEZ (o Supabase só mostra o resultado da última consulta). Ordem: 1, 2, 3, 4.
-- Rode os BLOCOS 1 E 4 ANTES de publicar o site. O site só manda tipo_imovel quando vem preenchido.

-- ============================== BLOCO 1: colunas novas (aditivo e seguro) ==============================
alter table clientes add column if not exists tipo_imovel text;
alter table clientes_pendentes add column if not exists tipo_imovel text;

-- ============================== BLOCO 2: alguém chegou a usar o tipo de logradouro? (SÓ LEITURA) ==============================
-- O site com Rua/Avenida ficou no ar por pouco tempo. Se der 0 e 0, não há nada a fazer.
select (select count(*) from clientes where tipo_logradouro is not null) as clientes_com_tipo_logradouro,
       (select count(*) from clientes_pendentes where tipo_logradouro is not null) as pendentes_com_tipo_logradouro;

-- ============================== BLOCO 3: só se o bloco 2 deu mais de 0 (junta o tipo de volta no endereço) ==============================
-- Rua + "Sete de Setembro - Centro" -> "Rua Sete de Setembro - Centro". Pule este bloco se o 2 deu 0 e 0.
-- update clientes set endereco = trim(tipo_logradouro || ' ' || coalesce(endereco, '')), tipo_logradouro = null where tipo_logradouro is not null;
-- update clientes_pendentes set endereco = trim(tipo_logradouro || ' ' || coalesce(endereco, '')), tipo_logradouro = null where tipo_logradouro is not null;

-- ============================== BLOCO 4: aprovar_pre_cadastro levando tipo_imovel e numero_endereco ==============================
-- Antes de rodar, confira o corpo da função viva: select pg_get_functiondef('aprovar_pre_cadastro(text, jsonb)'::regprocedure);
-- Igual à versão do sql/cliente_endereco_numero_tipo.sql, trocando tipo_logradouro por tipo_imovel.
create or replace function aprovar_pre_cadastro(p_id text, p_cliente jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pend   clientes_pendentes%rowtype;
  r        clientes%rowtype;
  v_doc    text;
  v_conf   text;
  v_novo   jsonb;
begin
  if current_user_role() is distinct from 'editor' then
    raise exception 'Só o escritório aprova pré-cadastro.';
  end if;

  -- trava a linha: dois cliques / duas pessoas aprovando o mesmo pré-cadastro entram em fila
  select * into v_pend from clientes_pendentes where id::text = p_id for update;
  if not found or coalesce(v_pend.status, 'pendente') <> 'pendente' then
    return jsonb_build_object('status', 'ja_processado');
  end if;

  r := jsonb_populate_record(null::clientes, p_cliente);
  if coalesce(trim(r.nome), '') = '' then
    raise exception 'Pré-cadastro sem nome.';
  end if;
  v_doc := regexp_replace(coalesce(r.documento, ''), '\D', '', 'g');

  select c.nome into v_conf from clientes c
  where lower(trim(c.nome)) = lower(trim(r.nome))
     or (v_doc <> '' and regexp_replace(coalesce(c.documento, ''), '\D', '', 'g') = v_doc)
  limit 1;
  if v_conf is not null then
    raise exception 'Já existe um cliente cadastrado com esse nome/CNPJ ("%") — revise manualmente antes de aprovar.', v_conf;
  end if;

  insert into clientes (nome, estado, cidade, documento, telefone, email, endereco, cep, contato, razao_social,
                        tags, notas, tipo_cliente, limite_credito, validade_analise_credito, tipo_pessoa,
                        inscricao_estadual, forma_pagamento, tipo_imovel, numero_endereco)
  values (r.nome, r.estado, r.cidade, r.documento, r.telefone, r.email, r.endereco, r.cep, r.contato, r.razao_social,
          coalesce(r.tags, '{}'), coalesce(r.notas, '{}'), r.tipo_cliente, r.limite_credito, r.validade_analise_credito, r.tipo_pessoa,
          r.inscricao_estadual, r.forma_pagamento, r.tipo_imovel, r.numero_endereco)
  returning to_jsonb(clientes.*) into v_novo;

  delete from clientes_pendentes where id::text = p_id;

  return jsonb_build_object('status', 'ok', 'cliente', v_novo);
end;
$$;
grant execute on function aprovar_pre_cadastro(text, jsonb) to authenticated;
