import type { ApplicationErrors } from '@equipe/errors'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { type MovimentoDeProcesso, ProcessosDoCorrespondente } from './ProcessosDoCorrespondente'

interface Processo {
	correspondenteId: string | null
	aberto: boolean
}

@injectable()
export class MockProcessosDoCorrespondente extends ProcessosDoCorrespondente {
	private readonly processos = new Map<string, Processo>()

	/** Como o teste monta a carga sem precisar do agregado de financiamento. */
	semear(processoId: string, correspondenteId: string | null, aberto = true): void {
		this.processos.set(processoId, { correspondenteId, aberto })
	}

	async contarAbertosPorCorrespondente(ids: string[]): Promise<Map<string, number>> {
		const carga = new Map(ids.map(id => [id, 0]))

		for (const processo of this.processos.values()) {
			if (!processo.aberto || processo.correspondenteId === null) continue

			const atual = carga.get(processo.correspondenteId)
			if (atual !== undefined) carga.set(processo.correspondenteId, atual + 1)
		}

		return carga
	}

	async listarAbertosDe(correspondenteId: string): Promise<string[]> {
		return [...this.processos.entries()]
			.filter(([, p]) => p.aberto && p.correspondenteId === correspondenteId)
			.map(([id]) => id)
			.sort()
	}

	/**
	 * Valida o lote inteiro antes de mover qualquer coisa. É o mock imitando a transação do
	 * banco: se ele movesse enquanto valida, o teste do lote com um id inválido passaria com
	 * metade dos processos já trocados.
	 */
	async transferirDaOrigem(origemId: string, destinoId: string): Promise<MovimentoDeProcesso[]> {
		const ids = await this.listarAbertosDe(origemId)
		for (const processoId of ids)
			this.processos.set(processoId, { correspondenteId: destinoId, aberto: true })
		return ids.map(processoId => ({ processoId, origemId }))
	}

	async transferir(
		processoIds: string[],
		destinoId: string,
		_tx?: unknown,
		esperadoId?: string | null,
	): Promise<MovimentoDeProcesso[]> {
		const movimentos: MovimentoDeProcesso[] = []

		for (const processoId of processoIds) {
			const processo = this.processos.get(processoId)
			if (!processo || !processo.aberto) {
				throw new BaseError<ApplicationErrors>('PROCESSO_NAO_ENCONTRADO', { processoId })
			}
			if (esperadoId !== undefined && processo.correspondenteId !== esperadoId)
				throw new BaseError<ApplicationErrors>('CORRESPONDENTE_MUDOU', { processoId })
			movimentos.push({ processoId, origemId: processo.correspondenteId })
		}

		for (const movimento of movimentos) {
			this.processos.set(movimento.processoId, { correspondenteId: destinoId, aberto: true })
		}

		return movimentos
	}
}
