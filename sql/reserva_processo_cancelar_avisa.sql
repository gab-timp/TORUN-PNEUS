-- Cancelar reserva de processo pelo representante agora avisa o escritório (sino, tipo reserva_processo,
-- link para o Estoque Previsto). Cancelamento feito pelo próprio escritório não gera aviso.
-- Só substitui a função cancelar_reserva_processo; nada de tabela nova. Rode ANTES de publicar (não há mudança no site).

create or replace function cancelar_reserva_processo(p_reserva_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r previsoes_reservas%rowtype;
  v_usada numeric;
begin
  select * into r from previsoes_reservas where id = p_reserva_id for update;
  if not found then raise exception 'Reserva não encontrada (talvez já cancelada).'; end if;
  if not (
    r.representante_id = auth.uid()
    or coalesce(current_user_role(), '') = 'editor'
    or current_user_is_admin()
  ) then
    raise exception 'Você não pode cancelar esta reserva.';
  end if;
  v_usada := reserva_usada(r.previsao_id, r.representante_id, r.codigo);
  if v_usada >= r.quantidade then raise exception 'Todo o saldo desta reserva já foi usado em propostas.'; end if;
  if v_usada = 0 then
    delete from previsoes_reservas where id = r.id;
  else
    update previsoes_reservas set quantidade = v_usada::integer, updated_at = now() where id = r.id;
  end if;

  if r.representante_id = auth.uid() then
    insert into notificacoes (tipo, titulo, descricao, link_view, link_id)
    select 'reserva_processo', 'Reserva cancelada: ' || coalesce(p.numero_processo, r.previsao_id),
           coalesce(r.representante_nome, 'Representante') || ' cancelou ' || (r.quantidade - v_usada::integer)
             || ' pneus da reserva (' || coalesce((select medida from produtos where codigo = r.codigo), r.codigo) || ').',
           'previsto', r.previsao_id
    from (select 1) x left join previsoes p on p.id = r.previsao_id;
  end if;
end;
$$;
grant execute on function cancelar_reserva_processo(uuid) to authenticated;
