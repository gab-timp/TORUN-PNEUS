-- Resgate: comprovante que o representante enviou ao pedido ped_mxgj01e6_p1mxpf (09/12/2026) e que
-- ficou só no storage, fora de entregas.anexos. Rode só depois de olhar o bloco 1.

-- 1) Como está hoje (confira se o anexo já foi religado à mão):
select id, numero_pedido, cliente, etapa, anexos from entregas where id = 'ped_mxgj01e6_p1mxpf';

-- 2) Religa o arquivo mais recente (os dois do storage são o mesmo COMPROVANTE_R.A_09.12.jpeg);
--    não faz nada se esse path já estiver na lista.
update entregas
   set anexos = coalesce(anexos, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
         'nome', 'COMPROVANTE_R.A_09.12.jpeg',
         'path', 'ped_mxgj01e6_p1mxpf/1796846504100-COMPROVANTE_R.A_09.12.jpeg',
         'tamanho', (select (metadata->>'size')::bigint from storage.objects
                      where bucket_id = 'entregas-anexos'
                        and name = 'ped_mxgj01e6_p1mxpf/1796846504100-COMPROVANTE_R.A_09.12.jpeg'),
         'criadoEm', '2026-12-09T20:01:42Z',
         'criadoPor', 'representante'))
 where id = 'ped_mxgj01e6_p1mxpf'
   and not exists (select 1 from jsonb_array_elements(coalesce(anexos, '[]'::jsonb)) a
                    where a->>'path' = 'ped_mxgj01e6_p1mxpf/1796846504100-COMPROVANTE_R.A_09.12.jpeg')
returning id, anexos;
