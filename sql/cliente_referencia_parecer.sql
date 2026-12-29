-- REFERÊNCIA COMERCIAL E PARECER DO REPRESENTANTE NO CADASTRO DO CLIENTE (29/12/2026)
-- Rode ANTES de publicar o site. Em blocos, um por vez: 1, depois 2, depois 3.

-- ============================== BLOCO 1: colunas novas (aditivo e seguro) ==============================
alter table clientes add column if not exists referencia_comercial text;
alter table clientes add column if not exists parecer_representante text;
alter table clientes_pendentes add column if not exists referencia_comercial text;
alter table clientes_pendentes add column if not exists parecer_representante text;

-- ============================== BLOCO 2: aprovação do pré-cadastro levando os dois campos ==============================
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
                        inscricao_estadual, forma_pagamento, tipo_imovel, numero_endereco,
                        referencia_comercial, parecer_representante)
  values (r.nome, r.estado, r.cidade, r.documento, r.telefone, r.email, r.endereco, r.cep, r.contato, r.razao_social,
          coalesce(r.tags, '{}'), coalesce(r.notas, '{}'), r.tipo_cliente, r.limite_credito, r.validade_analise_credito, r.tipo_pessoa,
          r.inscricao_estadual, r.forma_pagamento, r.tipo_imovel, r.numero_endereco,
          r.referencia_comercial, r.parecer_representante)
  returning to_jsonb(clientes.*) into v_novo;

  delete from clientes_pendentes where id::text = p_id;

  return jsonb_build_object('status', 'ok', 'cliente', v_novo);
end;
$$;
grant execute on function aprovar_pre_cadastro(text, jsonb) to authenticated;

-- ============================== BLOCO 3: conferência (deve dar true) ==============================
select pg_get_functiondef('aprovar_pre_cadastro(text, jsonb)'::regprocedure) like '%parecer_representante%' as funcao_atualizada;
