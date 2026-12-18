-- ATENÇÃO (18/12/2026): o tipo de logradouro (Rua/Avenida) foi substituído pelo tipo do imóvel -- veja sql/cliente_tipo_imovel.sql.
-- As colunas numero_endereco continuam valendo; tipo_logradouro deixou de ser usado pelo site.
-- NÚMERO E TIPO DO ENDEREÇO DO CLIENTE (18/12/2026).
-- O endereço do cliente era uma linha só ("Rua X, 123 - Centro"). Agora tem dois campos separados, no Novo cliente,
-- no pré-cadastro do representante, no Editar cliente e na ficha:
--   tipo_logradouro  = Rua, Avenida, Rodovia, Estrada, Travessa...
--   numero_endereco  = o número (texto: aceita "S/N", "123-A", "Km 12")
-- O campo endereco continua existindo e passa a guardar só o nome da via + bairro (sem o tipo e sem o número).
-- Os dois campos são opcionais; clientes antigos ficam como estão (endereco com tudo junto, tipo e número vazios).
--
-- RODE EM BLOCOS, UM POR VEZ (o Supabase só mostra o resultado da última consulta). Ordem: 1, 2, 3.
-- Rode os BLOCOS 1 E 2 ANTES de publicar o site. O site só manda os campos novos quando vêm preenchidos,
-- mas a aprovação do pré-cadastro (bloco 2) precisa levar os dois campos para o cliente.

-- ============================== BLOCO 1: colunas novas (aditivo e seguro) ==============================
alter table clientes add column if not exists tipo_logradouro text;
alter table clientes add column if not exists numero_endereco text;
alter table clientes_pendentes add column if not exists tipo_logradouro text;
alter table clientes_pendentes add column if not exists numero_endereco text;

-- ============================== BLOCO 2: confira a função viva ANTES de trocá-la (SÓ LEITURA) ==============================
-- A função aprovar_pre_cadastro que está no banco pode ser diferente da do arquivo aprovar_precadastro_atomico.sql.
-- Rode isto e compare o corpo com o BLOCO 3; se o vivo tiver algo a mais, leve para o bloco 3 antes de rodar.
select pg_get_functiondef('aprovar_pre_cadastro(text, jsonb)'::regprocedure);

-- ============================== BLOCO 3: aprovar_pre_cadastro levando os dois campos novos ==============================
-- Igual à versão de aprovar_precadastro_atomico.sql, só com tipo_logradouro e numero_endereco no insert.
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
                        inscricao_estadual, forma_pagamento, tipo_logradouro, numero_endereco)
  values (r.nome, r.estado, r.cidade, r.documento, r.telefone, r.email, r.endereco, r.cep, r.contato, r.razao_social,
          coalesce(r.tags, '{}'), coalesce(r.notas, '{}'), r.tipo_cliente, r.limite_credito, r.validade_analise_credito, r.tipo_pessoa,
          r.inscricao_estadual, r.forma_pagamento, r.tipo_logradouro, r.numero_endereco)
  returning to_jsonb(clientes.*) into v_novo;

  delete from clientes_pendentes where id::text = p_id;

  return jsonb_build_object('status', 'ok', 'cliente', v_novo);
end;
$$;
grant execute on function aprovar_pre_cadastro(text, jsonb) to authenticated;
