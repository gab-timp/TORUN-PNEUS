-- Inscrição estadual (opcional) no pré-cadastro do representante e no cliente.
-- clientes_pendentes: o representante preenche no formulário; clientes: o valor vai junto quando o escritório aprova.
-- Aditivo e seguro -- pode rodar a qualquer momento. Rode no SQL Editor do Supabase ANTES do deploy do site
-- (o site só manda a coluna quando o campo vem preenchido, mas aprovar um pré-cadastro com inscrição precisa dela em clientes).

alter table clientes add column if not exists inscricao_estadual text;
alter table clientes_pendentes add column if not exists inscricao_estadual text;
