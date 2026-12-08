-- Forma de pagamento do cliente (PIX, CARTÃO, BOLETO, DINHEIRO).
-- clientes_pendentes: campo obrigatório no pré-cadastro do representante; clientes: o valor vai junto na aprovação
-- e pode ser editado na ficha. Cliente PIX ou DINHEIRO fica fora da tela Limite de Crédito (sem análise de crédito).
-- Aditivo e seguro. Rode no SQL Editor do Supabase ANTES do deploy do site: o portal do representante passa a
-- mandar forma_pagamento em todo pré-cadastro, e sem a coluna o envio dá erro.

alter table clientes add column if not exists forma_pagamento text;
alter table clientes_pendentes add column if not exists forma_pagamento text;
