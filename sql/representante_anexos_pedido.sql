-- Representante anexa documento ao pedido em QUALQUER etapa
--
-- Problema: a política restritiva de UPDATE em entregas só deixa o representante alterar o pedido
-- enquanto etapa = 'PRE_VENDA'. Pedido direto nasce em ENTRADA, então o update de entregas.anexos
-- afetava 0 linhas SEM ERRO: o arquivo subia pro storage, mas a lista ficava vazia e o card do Varejo
-- não mostrava o anexo.
--
-- Solução: função que mexe SÓ na coluna anexos, só de pedido criado pelo próprio representante,
-- e só ACRESCENTA arquivos (não remove nem altera). A política de UPDATE segue intacta.
-- Rode no SQL Editor do Supabase ANTES do deploy do site.

create or replace function anexar_arquivos_pedido_representante(p_id text, p_novos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_resultado jsonb;
begin
  if coalesce(current_user_role(), '') <> 'representante' then
    raise exception 'Apenas representante usa esta função.';
  end if;
  if jsonb_typeof(p_novos) <> 'array' then
    raise exception 'Lista de anexos inválida.';
  end if;

  -- cada arquivo tem que estar na pasta do próprio pedido (o storage já nomeia assim)
  for v_item in select * from jsonb_array_elements(p_novos) loop
    if coalesce(v_item->>'path', '') not like (p_id || '/%') then
      raise exception 'Caminho de arquivo não pertence ao pedido.';
    end if;
  end loop;

  update entregas
     set anexos = coalesce(anexos, '[]'::jsonb) || p_novos
   where id = p_id
     and created_by = auth.uid()
  returning anexos into v_resultado;

  if v_resultado is null then
    raise exception 'Pedido não encontrado ou não é seu.';
  end if;
  return v_resultado;
end;
$$;

revoke all on function anexar_arquivos_pedido_representante(text, jsonb) from public;
grant execute on function anexar_arquivos_pedido_representante(text, jsonb) to authenticated;
