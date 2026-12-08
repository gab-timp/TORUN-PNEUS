-- Aviso na hora, no pré-cadastro do portal: "esse CNPJ/CPF já está cadastrado".
-- Função que o portal chama quando o representante termina de digitar o documento.
-- Devolve só a situação, sem expor dados de outro representante:
--   {"situacao":"cliente","nome":"..."}            -> já é cliente ativo
--   {"situacao":"meu","enviado_em":"2026-12-08"}   -> pré-cadastro em análise enviado por quem está perguntando
--   {"situacao":"outro"}                           -> pré-cadastro em análise enviado por outra pessoa (sem nome nem quem enviou)
--   {"situacao":"livre"}                           -> pode seguir
-- security definer: o representante não enxerga os pré-cadastros dos outros (RLS), mas precisa saber que existe.
-- Mesma regra da trava (sql/precadastro_trava_duplicado.sql): só os dígitos do documento, rejeitado não conta.
-- Aditivo e seguro rodar antes OU depois do deploy: sem a função o portal simplesmente não mostra o aviso
-- (e o envio continua barrado pelo gatilho).

create or replace function precadastro_consulta_documento(p_documento text)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_doc text := regexp_replace(coalesce(p_documento, ''), '\D', '', 'g');
  v_nome text;
  v_data date;
begin
  if auth.uid() is null then
    return jsonb_build_object('situacao', 'livre');
  end if;
  if length(v_doc) < 11 then
    return jsonb_build_object('situacao', 'livre');
  end if;

  select c.nome into v_nome
    from clientes c
   where regexp_replace(coalesce(c.documento, ''), '\D', '', 'g') = v_doc
   limit 1;
  if v_nome is not null then
    return jsonb_build_object('situacao', 'cliente', 'nome', v_nome);
  end if;

  select p.created_at::date into v_data
    from clientes_pendentes p
   where coalesce(p.status, 'pendente') <> 'rejeitado'
     and p.created_by = auth.uid()
     and regexp_replace(coalesce(p.documento, ''), '\D', '', 'g') = v_doc
   order by p.created_at desc
   limit 1;
  if v_data is not null then
    return jsonb_build_object('situacao', 'meu', 'enviado_em', v_data);
  end if;

  if exists (
    select 1 from clientes_pendentes p
     where coalesce(p.status, 'pendente') <> 'rejeitado'
       and regexp_replace(coalesce(p.documento, ''), '\D', '', 'g') = v_doc
  ) then
    return jsonb_build_object('situacao', 'outro');
  end if;

  return jsonb_build_object('situacao', 'livre');
end;
$$;

revoke all on function precadastro_consulta_documento(text) from public;
grant execute on function precadastro_consulta_documento(text) to authenticated;

-- Conferência (rodar sozinho, depois; troque pelo CNPJ de um cliente ativo):
-- select precadastro_consulta_documento('00.000.000/0000-00');
