import { escopoDe } from '@cliente/objects'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { Visita } from '@visita/entities'
import type { ApplicationErrors } from '@visita/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { VisitaRepository } from '@visita/repositories'

/**
 * Carrega a visita **já filtrada pelo alcance de quem pediu**.
 *
 * Fora do alcance responde `VISITA_NAO_ENCONTRADA`, e não `NAO_AUTORIZADO`: 403 confirmaria
 * a existência daquele id para quem não devia enxergá-lo, e a agenda de um corretor não é
 * assunto de outro. É a mesma escolha de `carregarNoAlcance` do interesse.
 */
export async function carregarVisitaNoAlcance(
	visitas: VisitaRepository,
	id: string,
	usuario: AuthenticatedUser,
	tx?: Transaction,
): Promise<Visita> {
	const visita = await visitas.findById(id, tx)
	const escopo = escopoDe(usuario)

	if (!visita || escopo.tipo === 'NENHUM') {
		throw new BaseError<ApplicationErrors>('VISITA_NAO_ENCONTRADA', { id })
	}

	/** A visita acontece antes de existir negociação: o correspondente não alcança. */
	if (escopo.tipo === 'ATRIBUIDOS') {
		throw new BaseError<ApplicationErrors>('VISITA_NAO_ENCONTRADA', { id })
	}

	/**
	 * O dono é o corretor gravado na visita. Reler a carteira do cliente daria outra
	 * resposta depois de uma redistribuição, e quem marcou a visita perderia acesso a ela no
	 * meio do atendimento.
	 */
	if (escopo.tipo === 'CARTEIRA' && visita.corretorId?.value !== escopo.corretorId) {
		throw new BaseError<ApplicationErrors>('VISITA_NAO_ENCONTRADA', { id })
	}

	return visita
}
