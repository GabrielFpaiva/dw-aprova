import { db } from '@shared/db/drizzle'
import { regraOperacional, usuario } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { PRAZOS_PADRAO, type Prazos, RegraOperacional } from '../entities'

export type { Prazos } from '../entities'
export { PRAZOS_PADRAO } from '../entities'

type Executor = Transaction | typeof db

/**
 * Os prazos vigentes, sem container: as leituras do Hub (A02, B01) são funções e métodos que não
 * recebem injeção, e o prazo de contato precisa ser o mesmo nas duas e na tela. Sem linha, os
 * padrões do pen.
 */
export async function prazosVigentes(executor: Executor = db): Promise<Prazos> {
	const [linha] = await executor
		.select({
			leadSemContatoDias: regraOperacional.leadSemContatoDias,
			processoParadoDias: regraOperacional.processoParadoDias,
			clienteSemContatoDias: regraOperacional.clienteSemContatoDias,
			acessoAposFimDias: regraOperacional.acessoAposFimDias,
		})
		.from(regraOperacional)
	return linha ?? PRAZOS_PADRAO
}

/** A regra com o nome de quem alterou por último — o "Alterado por …" da tela. */
export interface RegraLida {
	regra: RegraOperacional
	atualizadaPorNome: string | null
}

/** Os prazos da `G05`. As rotinas leem `prazos()`; a tela lê `buscar()` e grava `salvar()`. */
export abstract class RegrasOperacionais {
	abstract prazos(tx?: Transaction): Promise<Prazos>
	/** A linha como está, ou os padrões sem autor. Com `travar`, `for update` na transação. */
	abstract buscar(tx?: Transaction, travar?: boolean): Promise<RegraLida>
	/**
	 * Grava a linha `id = 1`. Na primeira vez (`criar`), insere com `on conflict do nothing` e
	 * devolve `false` se outro administrador inseriu antes — `for update` não trava linha que não
	 * existe.
	 */
	abstract salvar(regra: RegraOperacional, criar: boolean, tx: Transaction): Promise<boolean>
}

@injectable()
export class DrizzleRegrasOperacionais extends RegrasOperacionais {
	prazos(tx?: Transaction): Promise<Prazos> {
		return prazosVigentes(tx ?? db)
	}

	async buscar(tx?: Transaction, travar = false): Promise<RegraLida> {
		const consulta = (tx ?? db)
			.select({
				leadSemContatoDias: regraOperacional.leadSemContatoDias,
				processoParadoDias: regraOperacional.processoParadoDias,
				clienteSemContatoDias: regraOperacional.clienteSemContatoDias,
				acessoAposFimDias: regraOperacional.acessoAposFimDias,
				atualizadaEm: regraOperacional.atualizadaEm,
				atualizadaPor: regraOperacional.atualizadaPor,
				atualizadaPorNome: usuario.nome,
			})
			.from(regraOperacional)
			.leftJoin(usuario, eq(usuario.id, regraOperacional.atualizadaPor))
		const [linha] = await (travar ? consulta.for('update', { of: regraOperacional }) : consulta)
		if (!linha) return { regra: RegraOperacional.padrao(), atualizadaPorNome: null }
		const { atualizadaPorNome, atualizadaEm, atualizadaPor, ...prazos } = linha
		return {
			regra: RegraOperacional.restaurar({ prazos, atualizadaEm, atualizadaPor }),
			atualizadaPorNome,
		}
	}

	async salvar(regra: RegraOperacional, criar: boolean, tx: Transaction): Promise<boolean> {
		const valores = {
			...regra.prazos,
			atualizadaEm: regra.atualizadaEm ?? new Date(),
			atualizadaPor: regra.atualizadaPor,
		}
		if (criar) {
			const inseridas = await tx
				.insert(regraOperacional)
				.values({ id: 1, ...valores })
				.onConflictDoNothing({ target: regraOperacional.id })
				.returning({ id: regraOperacional.id })
			return inseridas.length === 1
		}
		await tx.update(regraOperacional).set(valores).where(eq(regraOperacional.id, 1))
		return true
	}
}
