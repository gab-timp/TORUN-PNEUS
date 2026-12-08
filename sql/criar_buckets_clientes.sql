-- Cria (se ainda não existirem) os dois buckets privados usados nos arquivos de clientes:
--   clientes-pendentes-anexos : documentos que o representante anexa no pré-cadastro (portal do representante)
--   clientes-arquivos         : botão "Arquivos" do perfil do cliente (escritório) e destino da cópia na aprovação
-- Sem o bucket o Supabase responde "Bucket not found" (status 400) ao anexar.
-- Seguro de rodar mais de uma vez. As políticas de acesso vêm de sql/precadastro_anexos.sql e sql/cliente_arquivos.sql.

insert into storage.buckets (id, name, public)
values ('clientes-pendentes-anexos', 'clientes-pendentes-anexos', false),
       ('clientes-arquivos', 'clientes-arquivos', false)
on conflict (id) do nothing;

-- CONFERÊNCIA (uma linha só): bucket_pendentes = 1, bucket_arquivos = 1,
-- politicas_pendentes = 2 (ver e subir) e politicas_arquivos = 3 (rep. não vê, editor sobe, admin).
-- Se politicas_pendentes vier 0, falta rodar sql/precadastro_anexos.sql; se politicas_arquivos vier 0, sql/cliente_arquivos.sql.
select
  (select count(*) from storage.buckets where id = 'clientes-pendentes-anexos') as bucket_pendentes,
  (select count(*) from storage.buckets where id = 'clientes-arquivos') as bucket_arquivos,
  (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
     and policyname in ('dono ou editor ve anexos precadastro', 'dono ou editor sobe anexo precadastro')) as politicas_pendentes,
  (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
     and (qual ilike '%clientes-arquivos%' or with_check ilike '%clientes-arquivos%')) as politicas_arquivos;
