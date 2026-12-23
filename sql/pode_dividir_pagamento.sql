-- PAGAMENTO EM MAIS DE UMA FORMA: LIBERADO POR PESSOA (decidido com o usuario em 23/12/2026).
--
--   * user_roles.pode_dividir_pagamento: todos começam desligados; o administrador liga em Usuários > Editar acesso
--     ou em Administração > Telas e permissões.
--   * Representante sem a liberação não cria divisão nem acrescenta forma. Num pedido que já está dividido
--     (o escritório dividiu, ou a liberação foi tirada depois) ele pode mudar valores ou remover uma forma.
--   * Só o login de representante é barrado aqui. Usuário interno que usa o portal só perde o botão na tela:
--     ele já pode dividir pela janela do pedido em Entregas, e o banco não distingue de onde veio a gravação.
--
-- RODE ESTE ARQUIVO ANTES de publicar o site. Pode rodar de novo à vontade. Não faz UPDATE em linha nenhuma.
-- É um gatilho à parte: rodar de novo os SQLs de crédito não desfaz esta trava.

begin;

alter table user_roles add column if not exists pode_dividir_pagamento boolean not null default false;
-- já criada por sql/pedido_pagamento_dividido.sql; repetida aqui para o gatilho nunca ficar sem a coluna
alter table entregas add column if not exists divisao_pagamento jsonb;

create or replace function travar_divisao_pagamento_representante()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_depois int := 0;
  v_antes int := 0;
begin
  if coalesce(current_user_role(), '') <> 'representante' then return NEW; end if;
  if jsonb_typeof(NEW.divisao_pagamento) = 'array' then v_depois := jsonb_array_length(NEW.divisao_pagamento); end if;
  if v_depois < 2 then return NEW; end if;
  if TG_OP = 'UPDATE' then
    if jsonb_typeof(OLD.divisao_pagamento) = 'array' then v_antes := jsonb_array_length(OLD.divisao_pagamento); end if;
  end if;
  if v_depois <= v_antes then return NEW; end if;  -- já estava dividido: ajustar ou tirar pode, acrescentar não
  if exists (select 1 from user_roles where user_id = auth.uid() and pode_dividir_pagamento) then return NEW; end if;
  raise exception 'Você não está liberado para pagamento em mais de uma forma. Deixe uma forma só.';
end;
$$;

drop trigger if exists trg_travar_divisao_pagamento on entregas;
create trigger trg_travar_divisao_pagamento
  before insert or update on entregas
  for each row execute function travar_divisao_pagamento_representante();

commit;

-- CONFERENCIA (rode depois, sozinha). Deve voltar: coluna 1, gatilho 1, liberados 0.
select
  (select count(*) from information_schema.columns where table_name = 'user_roles' and column_name = 'pode_dividir_pagamento') as coluna,
  (select count(*) from pg_trigger where tgname = 'trg_travar_divisao_pagamento' and not tgisinternal) as gatilho,
  (select count(*) from user_roles where pode_dividir_pagamento) as liberados;
