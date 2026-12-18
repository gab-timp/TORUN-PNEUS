-- Pré-posto NÃO pode ver nada do líder (nem o nome nem a comissão que o líder ganha em cima).
--
-- Problema: a comissão do líder fica dentro de vendas.sub_representantes (entrada com "lider": true). O portal lia essa
-- coluna inteira, então o pré-posto recebia no navegador (aba Rede do F12) o nome e o valor do Márcio, mesmo sem aparecer na tela.
--
-- Correção: o portal passa a ler a view vendas_portal, onde a coluna sub_representantes vem SEM as entradas de líder
-- que não são da própria pessoa. O líder continua vendo a dele; o escritório (não-representante) vê tudo, como antes.
--
-- Rode CADA bloco sozinho, na ordem, ANTES do deploy do site. Se o bloco 2 não rodar, o site cai na leitura antiga (sem erro).

-- ============================== BLOCO 1: função que tira as entradas de líder dos outros ==============================
create or replace function sub_representantes_visiveis(subs jsonb)
returns jsonb
language sql
stable
as $$
  select case
    when current_user_role() <> 'representante' then subs
    else coalesce((
      select jsonb_agg(s)
      from jsonb_array_elements(case when jsonb_typeof(subs) = 'array' then subs else '[]'::jsonb end) as s
      where coalesce(s->>'lider', 'false') <> 'true'
         or lower(trim(both from s->>'nome')) in (select meus_nomes_representante())
    ), '[]'::jsonb)
  end
$$;
grant execute on function sub_representantes_visiveis(jsonb) to authenticated;

-- ============================== BLOCO 2: view que o portal passa a ler ==============================
-- security_invoker: a política de acesso de "vendas" (representante só vê as suas) continua valendo.
create or replace view vendas_portal with (security_invoker = true) as
select id, data, numero_nf_venda, numero_pedido, cliente, quantidade_pneus, valor_venda, valor_recebido,
       vendedor, comissao, forma_pagamento, obs,
       sub_representantes_visiveis(sub_representantes) as sub_representantes
from vendas;
grant select on vendas_portal to authenticated;

-- ============================== BLOCO 3: conferência (rode sozinha, logado como admin no site não vale: use o SQL Editor) ==============================
-- Deve devolver false (nenhuma entrada de líder escapa para quem é representante) -- só faz sentido testando com o login do pré-posto no portal:
-- aba Rede do navegador, requisição "vendas_portal": o campo sub_representantes NÃO pode ter o nome do líder.
select count(*) as vendas_com_lider from vendas where sub_representantes @> '[{"lider": true}]'::jsonb;
