-- SEM VENDA em TEMPO REAL: liga o Supabase Realtime nas tabelas do Sem Venda (e garante a tabela de processos do Varejo).
--
-- Com isto, o que uma pessoa muda no Sem Venda (processo, reserva, venda, produto, vendedor...) aparece sozinho na tela
-- de quem estiver com o Sem Venda aberto, sem F5. O site recarrega os dados quando chega o aviso (não usa o conteúdo do
-- evento: a reserva de cliente de outro executivo só vem mascarada pela função sv_reservas_lista).
--
-- ORDEM: pode rodar antes ou depois de publicar o site novo (sem o SQL o site funciona como antes, só sem o tempo real).
-- Pode rodar mais de uma vez (só adiciona o que ainda não está). Rode o script INTEIRO no SQL Editor do Supabase.

do $$
declare t text;
begin
  foreach t in array array['sv_produtos', 'sv_previsoes', 'sv_reservas', 'sv_vendedores', 'sv_representantes', 'sv_transportadoras', 'previsoes'] loop
    if to_regclass('public.' || t) is not null
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- conferência: tem que listar as 7 tabelas
select tablename from pg_publication_tables
where pubname = 'supabase_realtime' and schemaname = 'public'
  and tablename in ('sv_produtos', 'sv_previsoes', 'sv_reservas', 'sv_vendedores', 'sv_representantes', 'sv_transportadoras', 'previsoes')
order by tablename;
