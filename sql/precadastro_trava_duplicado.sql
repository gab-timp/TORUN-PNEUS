-- Trava de pré-cadastro duplicado (clientes_pendentes).
-- Bloqueia o INSERT quando já existe, em clientes_pendentes OU em clientes (ativo):
--   * o mesmo nome (sem diferença de maiúsculas/minúsculas e espaços), ou
--   * o mesmo documento (só os dígitos; documento vazio não conta).
-- Mesma regra que a aprovação já usa no app.js (aprovarPreCadastro).
-- Aditivo e seguro rodar antes OU depois do deploy: o portal funciona com ou sem a trava.
-- Só vale para INSERT novo; os registros que já existem não são mexidos.
-- O lock por chave (nome/documento) segura dois envios simultâneos do mesmo cliente (duplo clique, ouvinte repetido).

create or replace function trava_precadastro_duplicado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nome text := lower(trim(regexp_replace(coalesce(NEW.nome, ''), '\s+', ' ', 'g')));
  v_doc  text := regexp_replace(coalesce(NEW.documento, ''), '\D', '', 'g');
begin
  if v_nome <> '' then
    perform pg_advisory_xact_lock(hashtext('precad_nome:' || v_nome));
  end if;
  if v_doc <> '' then
    perform pg_advisory_xact_lock(hashtext('precad_doc:' || v_doc));
  end if;

  if v_nome <> '' and (
       exists (select 1 from clientes_pendentes p where coalesce(p.status, 'pendente') <> 'rejeitado' and lower(trim(regexp_replace(coalesce(p.nome, ''), '\s+', ' ', 'g'))) = v_nome)
    or exists (select 1 from clientes c where lower(trim(regexp_replace(coalesce(c.nome, ''), '\s+', ' ', 'g'))) = v_nome)
  ) then
    raise exception 'Já existe um cliente ou pré-cadastro com esse nome.' using errcode = 'P0001';
  end if;

  if v_doc <> '' and (
       exists (select 1 from clientes_pendentes p where coalesce(p.status, 'pendente') <> 'rejeitado' and regexp_replace(coalesce(p.documento, ''), '\D', '', 'g') = v_doc)
    or exists (select 1 from clientes c where regexp_replace(coalesce(c.documento, ''), '\D', '', 'g') = v_doc)
  ) then
    raise exception 'Já existe um cliente ou pré-cadastro com esse CNPJ/CPF.' using errcode = 'P0001';
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_trava_precadastro_duplicado on clientes_pendentes;
create trigger trg_trava_precadastro_duplicado
before insert on clientes_pendentes
for each row
execute function trava_precadastro_duplicado();

-- Conferência (rodar sozinho, depois): tem que listar o gatilho.
-- select tgname from pg_trigger where tgrelid = 'clientes_pendentes'::regclass and not tgisinternal;
