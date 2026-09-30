import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'
import type { AnotacaoLida } from './LeiturasDoHub'

/**
 * As anotações da linha do tempo de uma negociação (task 67), da mais antiga para a mais nova, com o
 * nome de quem escreveu. É a leitura que as três linhas do tempo compartilham — a B08 do corretor, a
 * A06 do Gerente e a C02 do correspondente —, e quem a chama já conferiu o alcance.
 */
export async function anotacoesDaNegociacao(negociacaoId: string): Promise<AnotacaoLida[]> {
	const { rows } = await db.execute<{
		id: string
		texto: string
		em: string | Date
		autor: string
		papel: string
	}>(sql`
		select a.id, a.texto, a.em, u.nome as autor, a.autor_papel as papel
		from anotacao_da_negociacao a join usuario u on u.id = a.autor_id
		where a.negociacao_id = ${negociacaoId}
		order by a.em, a.id
	`)
	return rows.map(a => ({ id: a.id, texto: a.texto, em: new Date(a.em), autor: a.autor, papel: a.papel }))
}
