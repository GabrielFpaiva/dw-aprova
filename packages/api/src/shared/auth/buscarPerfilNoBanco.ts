import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import { eq } from 'drizzle-orm'
import { papelVigente } from './Papel'
import type { BuscarPerfilDeAcesso } from './PerfilDeAcesso'

/**
 * Lê o perfil direto da tabela, uma consulta por requisição autenticada.
 *
 * Sem cache de propósito: o ganho seria de microssegundos e o custo seria uma janela em que
 * alguém desativado continua entrando, que é exatamente o que a tela A11 promete que não
 * acontece. Se um dia pesar, o lugar de resolver é aqui, com invalidação na desativação.
 *
 * `papel` é `varchar` no banco, então o valor lido pode não ser um papel conhecido — o que
 * significa migration aplicada pela metade ou escrita por fora. Nesse caso o acesso é
 * negado, e não elevado a um padrão qualquer. O nome antigo do Gerente (`DONO`, antes da 0047) é
 * lido como `GERENTE`: a migration vai à mão depois do deploy, e nessa janela a linha ainda diz `DONO`.
 */
export const buscarPerfilNoBanco: BuscarPerfilDeAcesso = async id => {
	const [linha] = await db
		.select({ papel: usuario.papel, ativo: usuario.ativo })
		.from(usuario)
		.where(eq(usuario.id, id))
		.limit(1)

	const papel = linha ? papelVigente(linha.papel) : null
	if (!linha || !papel) return null

	return { papel, ativo: linha.ativo }
}
