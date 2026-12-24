import { type SQL, sql } from 'drizzle-orm'

/**
 * O lead e os leads da captura que se fundiram nele no vínculo (task 75), como lista para `in`. A fusão apaga o lead da
 * captura, mas os eventos dele ficam com o id que sumiu (a trilha é histórico, e não se reescreve); o `vincular_lead`
 * com `fundido`, gravado no lead que ficou, guarda esse id em `leadDaCapturaId`. É por ele que a leitura segue a fusão
 * (N4–N6, revisão 2 da #439): o envio que a gerente tirou, o lead que ela moveu e o contato feito antes do vínculo
 * continuam valendo no lead que ficou. Os envios não precisam disto: passam ao lead que ficou (`passarAoLead`).
 *
 * Recursivo, para a cadeia (A em B, B em C), que o vínculo de hoje não faz (o lead que ficou tem cliente, e o vínculo o
 * recusa com `LEAD_JA_VINCULADO`); o `union` para em ciclo. Pelo índice da entidade (`evento_auditoria_entidade_idx`).
 * `leadId` pode ser coluna da consulta de fora (`e.lead_id`, `l.id`).
 */
export const leadsDaFusao = (leadId: SQL) => sql`(
	with recursive fusao(id) as (
		select ${leadId}::uuid
		union
		select (v.dados ->> 'leadDaCapturaId')::uuid
		from evento_auditoria v join fusao f on v.entidade = 'lead' and v.entidade_id = f.id
		where v.acao = 'vincular_lead' and (v.dados ->> 'fundido')::boolean
	)
	select id from fusao
)`
