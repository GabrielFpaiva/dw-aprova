import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { type DispositivoDaEquipe, DispositivoDaEquipeRepository } from './DispositivoDaEquipeRepository'
import type { PlataformaDispositivo } from './DispositivoRepository'

@injectable()
export class MockDispositivoDaEquipeRepository extends DispositivoDaEquipeRepository {
	/** A ordem do Map é a de `visto_em`: registrar de novo tira e põe no fim. */
	private readonly porToken = new Map<string, DispositivoDaEquipe>()
	private proximoId = 1

	async registrar(
		usuarioId: string,
		token: string,
		plataforma: PlataformaDispositivo,
		_tx?: Transaction,
	): Promise<boolean> {
		const existente = this.porToken.get(token)
		this.porToken.delete(token)
		this.porToken.set(token, {
			id: existente?.id ?? `dispositivo-da-equipe-${this.proximoId++}`,
			usuarioId,
			token,
			plataforma,
		})
		return existente !== undefined
	}

	async remover(usuarioId: string, token: string, _tx?: Transaction): Promise<DispositivoDaEquipe | null> {
		const existente = this.porToken.get(token)
		if (!existente || existente.usuarioId !== usuarioId) return null

		this.porToken.delete(token)
		return existente
	}

	async doUsuario(usuarioId: string, _tx?: Transaction): Promise<DispositivoDaEquipe[]> {
		return [...this.porToken.values()].filter(d => d.usuarioId === usuarioId)
	}

	async descartar(token: string, _tx?: Transaction): Promise<void> {
		this.porToken.delete(token)
	}

	async podarExcedentes(usuarioId: string, limite: number, _tx?: Transaction): Promise<number> {
		const doUsuario = [...this.porToken.values()].filter(d => d.usuarioId === usuarioId)
		const excedentes = doUsuario.slice(0, Math.max(0, doUsuario.length - limite))
		for (const d of excedentes) this.porToken.delete(d.token)
		return excedentes.length
	}
}
