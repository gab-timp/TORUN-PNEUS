-- APROVAR PRÉ-CADASTRO EM UMA ÚNICA OPERAÇÃO (18/12/2026).
--
-- Problema: o site criava o cliente e só depois apagava o pré-cadastro, em chamadas separadas. Se a segunda falhasse
-- (ou houvesse clique duplo / duas pessoas aprovando), o cliente existia E o pré-cadastro continuava "pendente"
-- (caso SAO BENTO TRANSPORTES). Agora a função aprovar_pre_cadastro faz as duas coisas numa transação só:
-- trava a linha do pré-cadastro, confere duplicidade, cria o cliente e apaga o pré-cadastro. Se algo falhar, nada muda.
-- Vincular ao representante e copiar anexos continuam sendo feitos pelo site logo depois.
--
-- RODE EM BLOCOS, UM POR VEZ (o Supabase só mostra o resultado da última consulta). Ordem: 1, 2.
-- Rode o BLOCO 1 ANTES de publicar o site (o site novo chama esta função).
-- Aditivo: cria uma função; não faz UPDATE/DELETE em tabela existente, nenhuma trigger de dados dispara agora.

-- ============================== BLOCO 1: função ==============================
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
                        inscricao_estadual, forma_pagamento)
  values (r.nome, r.estado, r.cidade, r.documento, r.telefone, r.email, r.endereco, r.cep, r.contato, r.razao_social,
          coalesce(r.tags, '{}'), coalesce(r.notas, '{}'), r.tipo_cliente, r.limite_credito, r.validade_analise_credito, r.tipo_pessoa,
          r.inscricao_estadual, r.forma_pagamento)
  returning to_jsonb(clientes.*) into v_novo;

  delete from clientes_pendentes where id::text = p_id;

  return jsonb_build_object('status', 'ok', 'cliente', v_novo);
end;
$$;
grant execute on function aprovar_pre_cadastro(text, jsonb) to authenticated;

-- ============================== BLOCO 2: pré-cadastros que já ficaram presos (SÓ LEITURA) ==============================
-- Lista os pendentes que já têm cliente com o mesmo nome ou documento. Confira a lista antes de decidir o que fazer
-- (o site resolve cada um pelo botão "Rejeitar"; nada é apagado por este SQL).
select p.nome as pre_cadastro, p.documento, p.status, p.created_at, c.nome as cliente_existente
from clientes_pendentes p
join clientes c
  on lower(trim(c.nome)) = lower(trim(p.nome))
  or (regexp_replace(coalesce(p.documento, ''), '\D', '', 'g') <> ''
      and regexp_replace(coalesce(c.documento, ''), '\D', '', 'g') = regexp_replace(coalesce(p.documento, ''), '\D', '', 'g'))
where coalesce(p.status, 'pendente') = 'pendente'
order by p.created_at;
