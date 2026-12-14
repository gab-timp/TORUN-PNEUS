-- CEP no pré-cadastro do representante (preenchido sozinho a partir do endereço, via ViaCEP).
-- clientes já tem a coluna cep; falta só em clientes_pendentes. Aditivo e seguro.
-- Rode no SQL Editor do Supabase ANTES do deploy do site (o site só manda cep quando o campo vem preenchido).

alter table clientes_pendentes add column if not exists cep text;
