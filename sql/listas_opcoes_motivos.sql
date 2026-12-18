-- Listas editáveis de MOTIVOS em Administração > Listas e opções:
--   motivo_declinio          motivos de declinar uma proposta (portal do representante)
--   motivo_negacao_credito   motivos de negar crédito num pedido de boleto (análise do financeiro)
--
-- Os valores iniciais são exatamente o que o código tinha, com a mesma maiúscula e minúscula (nada existente muda).
-- "Outro" é FIXO nas duas listas e fica sempre no fim: não dá para renomear, desativar nem mover, para sempre sobrar uma saída
-- quando nenhum motivo serve (ordem 900, depois de qualquer item novo).
--
-- O motivo escolhido é gravado como TEXTO em cada proposta ou pedido (entregas.declinada_motivo e entregas.credito_motivo; o
-- credito_pedido_eventos.motivo guarda o histórico da decisão). RENOMEAR (renomear_motivo) muda só o nome na lista: as propostas e
-- os pedidos antigos continuam escritos com o nome da época, como histórico. De propósito NENHUM UPDATE é feito em entregas: essa
-- tabela tem gatilhos de baixa automática de estoque, avisos e travas de crédito. A prévia só conta quantos registros guardam o
-- nome antigo. Adicionar, reordenar e desativar também não mexem em nenhum registro.
--
-- Depende de sql/listas_opcoes.sql (a tabela e as políticas) e de sql/listas_opcoes_catalogo.sql (reordenar_lista_opcoes).
-- Rode ANTES do deploy do site. É aditivo: o site antigo ignora tudo isto, e o site novo funciona sem estas linhas (usa os motivos
-- de sempre). Rode o script INTEIRO no SQL Editor do Supabase.

-- 1) não repetir um nome que difira só por maiúscula, dentro de cada lista (o mesmo índice de sql/listas_opcoes_armazens.sql)
create unique index if not exists listas_opcoes_lista_valor_ci_idx on listas_opcoes (lista, lower(valor));

-- 2) valores iniciais = o que o código tinha. "Outro" é fixo e fica no fim.
insert into listas_opcoes (lista, valor, ordem, cor, fixo, extra) values
  ('motivo_declinio', 'Preço acima do mercado', 10, null, false, '{}'),
  ('motivo_declinio', 'Cliente desistiu', 20, null, false, '{}'),
  ('motivo_declinio', 'Comprou de outro fornecedor', 30, null, false, '{}'),
  ('motivo_declinio', 'Prazo de entrega', 40, null, false, '{}'),
  ('motivo_declinio', 'Condição de pagamento', 50, null, false, '{}'),
  ('motivo_declinio', 'Sem estoque da medida', 60, null, false, '{}'),
  ('motivo_declinio', 'Outro', 900, null, true, '{}'),
  ('motivo_negacao_credito', 'Limite insuficiente para o histórico do cliente', 10, null, false, '{}'),
  ('motivo_negacao_credito', 'Títulos em atraso', 20, null, false, '{}'),
  ('motivo_negacao_credito', 'Documentação incompleta', 30, null, false, '{}'),
  ('motivo_negacao_credito', 'Outro', 900, null, true, '{}')
on conflict (lista, valor) do nothing;

-- 3) quantas propostas e pedidos guardam cada motivo (coluna "Em uso" da tela). Só lê.
create or replace function motivo_em_uso()
returns table (lista text, valor text, registros bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador.';
  end if;
  return query
    select 'motivo_declinio'::text, e.declinada_motivo::text, count(*)
      from entregas e where coalesce(btrim(e.declinada_motivo), '') <> '' group by e.declinada_motivo
    union all
    select 'motivo_negacao_credito'::text, e.credito_motivo::text, count(*)
      from entregas e where coalesce(btrim(e.credito_motivo), '') <> '' group by e.credito_motivo;
end;
$$;

-- 4) renomear motivo, com prévia. p_confirmar = false: só devolve a contagem e não grava nada.
--    p_confirmar = true: troca o nome na lista (e só nela).
create or replace function renomear_motivo(p_lista text, p_de text, p_para text, p_confirmar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_de text := btrim(coalesce(p_de, ''));
  v_para text := regexp_replace(btrim(coalesce(p_para, '')), '\s+', ' ', 'g');
  v_fixo boolean;
  v_reg bigint;
begin
  if not current_user_is_admin() then
    raise exception 'Só administrador pode renomear.';
  end if;
  if p_lista is null or p_lista not in ('motivo_declinio', 'motivo_negacao_credito') then
    raise exception 'Lista de motivos inválida.';
  end if;
  select o.fixo into v_fixo from listas_opcoes o where o.lista = p_lista and o.valor = v_de;
  if not found then
    raise exception '"%" não está na lista de motivos.', v_de;
  end if;
  if v_fixo then
    raise exception '% é fixo e não pode ser renomeado.', v_de;
  end if;
  if v_para = '' or char_length(v_para) > 60 then
    raise exception 'Digite um nome de até 60 caracteres.';
  end if;
  if v_para = v_de then
    raise exception 'O nome novo é igual ao atual.';
  end if;
  -- só a maiúscula mudando é permitido; outro item da lista com o mesmo nome (sem diferenciar maiúscula) não
  if exists (select 1 from listas_opcoes o where o.lista = p_lista and lower(o.valor) = lower(v_para) and o.valor <> v_de) then
    raise exception 'Já existe "%" na lista de motivos.', v_para;
  end if;

  -- só informativo: quantos registros continuam escritos com o nome antigo (nenhum é alterado)
  if p_lista = 'motivo_declinio' then
    select count(*) into v_reg from entregas where declinada_motivo = v_de;
  else
    select count(*) into v_reg from entregas where credito_motivo = v_de;
  end if;

  if p_confirmar then
    update listas_opcoes set valor = v_para where lista = p_lista and valor = v_de;
  end if;

  return jsonb_build_object('lista', p_lista, 'de', v_de, 'para', v_para, 'registros', v_reg, 'aplicado', p_confirmar);
end;
$$;

revoke all on function motivo_em_uso() from public, anon;
revoke all on function renomear_motivo(text, text, text, boolean) from public, anon;
grant execute on function motivo_em_uso() to authenticated;
grant execute on function renomear_motivo(text, text, text, boolean) to authenticated;

notify pgrst, 'reload schema';

-- confere: 7 motivos de declínio e 4 de negação de crédito, com "Outro" fixo no fim de cada lista
select lista, valor, ordem, ativo, fixo from listas_opcoes where lista in ('motivo_declinio', 'motivo_negacao_credito') order by lista, ordem;
