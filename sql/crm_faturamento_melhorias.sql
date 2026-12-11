-- CRM > Financeiro > Faturamento: melhorias de 11/12/2026
--   1) "Salvar percentuais": grava só o % de comissão do mês, sem criar lançamento (função nova).
--   2) Aviso no bloco do representante: a comissão salva passa a guardar o faturamento que cada cliente tinha NA HORA de salvar
--      (coluna nova faturamento_base). Quando um lançamento é corrigido ou excluído depois, a tela vê que o faturamento
--      mudou e avisa a Beth para salvar de novo.
-- Pré-requisitos: crm_faturamento.sql, crm_metas_por_sistema.sql, crm_representante_painel.sql e crm_papel_administrador.sql.
-- Pode rodar de novo. Rode o script INTEIRO no SQL Editor do Supabase (ele mostra só o resultado da última consulta).
-- Quem pode: o financeiro e o Administrador do CRM (a mesma regra de salvar, corrigir e excluir lançamento).

-- ---------------------------------------------------------------- 1) salvar só os percentuais do mês
create or replace function crm_salvar_percentuais_comissao(p_sistema text, p_mes date, p_percentuais jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mes date;
  x jsonb;
begin
  if (current_user_crm_papel() is distinct from 'financeiro' and not current_user_crm_admin()) or not crm_pode_escrever() then
    raise exception 'Só o financeiro salva o percentual de comissão aqui.' using errcode = '42501';
  end if;
  if p_sistema is null or p_sistema not in ('atacado', 'encomenda') then
    raise exception 'Sistema inválido.';
  end if;
  if p_mes is null then
    raise exception 'Informe o mês.';
  end if;
  if p_percentuais is null or jsonb_typeof(p_percentuais) <> 'array' or jsonb_array_length(p_percentuais) = 0 then
    raise exception 'Informe o percentual de pelo menos um executivo.';
  end if;
  v_mes := date_trunc('month', p_mes)::date;

  for x in select value from jsonb_array_elements(p_percentuais) loop
    if (x->>'executivo_user_id') is null or (x->>'percentual') is null then continue; end if;
    if (x->>'percentual')::numeric < 0 or (x->>'percentual')::numeric > 100 then
      raise exception 'O percentual de comissão tem que ficar entre 0 e 100.';
    end if;
    -- mesma gravação do "Salvar lançamento": um % por executivo, mês e sistema
    insert into crm_comissao_percentual (executivo_user_id, mes, sistema, percentual, atualizado_por, atualizado_em)
    values ((x->>'executivo_user_id')::uuid, v_mes, p_sistema, round((x->>'percentual')::numeric, 2), auth.uid(), now())
    on conflict (executivo_user_id, mes, sistema) do update
      set percentual = excluded.percentual, atualizado_por = auth.uid(), atualizado_em = now();
  end loop;
end;
$$;

revoke all on function crm_salvar_percentuais_comissao(text, date, jsonb) from public;
grant execute on function crm_salvar_percentuais_comissao(text, date, jsonb) to authenticated;

-- ---------------------------------------------------------------- 2) faturamento "de referência" da comissão do representante
alter table crm_representante_comissao add column if not exists faturamento_base numeric(14,2);

-- Depois de salvar a comissão (crm_salvar_comissao_representante), a tela chama esta função: ela lê no banco quanto cada
-- cliente do representante tinha faturado no mês e guarda ao lado da comissão. Não mexe no valor nem na data do salvamento.
-- (Fica separada da função que salva para não reescrever uma função que já está em uso.)
create or replace function crm_marcar_base_comissao_representante(p_sistema text, p_representante text, p_mes date)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if (current_user_crm_papel() is distinct from 'financeiro' and not current_user_crm_admin()) or not crm_pode_escrever() then
    raise exception 'Só o financeiro lança a comissão do representante.' using errcode = '42501';
  end if;
  if p_sistema is null or p_sistema not in ('atacado', 'encomenda') then
    raise exception 'Sistema inválido.';
  end if;
  if p_mes is null or extract(day from p_mes) <> 1 then
    raise exception 'Mês inválido.';
  end if;

  update crm_representante_comissao c
     set faturamento_base = coalesce((
           select sum(i.valor)
             from crm_faturamento_itens i
             join crm_faturamento_lancamentos l on l.id = i.lancamento_id
            where i.sistema = p_sistema
              and i.cliente = c.cliente
              and l.periodo_de >= p_mes
              and l.periodo_de < (p_mes + interval '1 month')::date), 0)
   where c.sistema = p_sistema and c.representante = p_representante and c.mes = p_mes;
end;
$$;

revoke all on function crm_marcar_base_comissao_representante(text, text, date) from public;
grant execute on function crm_marcar_base_comissao_representante(text, text, date) to authenticated;

-- As comissões que já estavam salvas ganham a referência de hoje (sem ela a tela não consegue avisar de nada).
-- Só preenche onde ainda está vazio, então rodar de novo não apaga aviso nenhum.
update crm_representante_comissao c
   set faturamento_base = coalesce((
         select sum(i.valor)
           from crm_faturamento_itens i
           join crm_faturamento_lancamentos l on l.id = i.lancamento_id
          where i.sistema = c.sistema
            and i.cliente = c.cliente
            and l.periodo_de >= c.mes
            and l.periodo_de < (c.mes + interval '1 month')::date), 0)
 where c.faturamento_base is null;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------- confere (tudo deve vir true)
select
  (select count(*) = 1 from pg_proc where proname = 'crm_salvar_percentuais_comissao') as funcao_percentuais,
  (select count(*) = 1 from pg_proc where proname = 'crm_marcar_base_comissao_representante') as funcao_base,
  (select count(*) = 1 from information_schema.columns
    where table_name = 'crm_representante_comissao' and column_name = 'faturamento_base') as coluna_base,
  (select count(*) = 0 from crm_representante_comissao where faturamento_base is null) as nenhuma_sem_base,
  -- nenhuma função do CRM ficou liberada só para o financeiro (o Administrador também entra)
  (select count(*) = 0 from pg_proc
     where prokind = 'f' and position('current_user_crm_papel() is distinct from ''financeiro''' in prosrc) > 0
       and position('not current_user_crm_admin()' in prosrc) = 0) as nenhuma_so_financeiro;
