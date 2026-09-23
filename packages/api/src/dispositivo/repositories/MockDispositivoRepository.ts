import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { type Dispositivo, DispositivoRepository, type PlataformaDispositivo } from './DispositivoRepository'

@injectable()
export class MockDispositivoRepository extends DispositivoRepository {
	private readonly porToken = new Map<string, Dispositivo>()
	private proximoId = 1

	async registrar(
		clienteId: string,
		token: string,
		plataforma: PlataformaDispositivo,
		_tx?: Transaction,
	): Promise<boolean> {
		const existente = this.porToken.get(token)
		this.porToken.set(token, {
			id: existente?.id ?? `dispositivo-${this.proximoId++}`,
			clienteId,
			token,
			plataforma,
		})
		return existente !== undefined
	}

	async remover(clienteId: string, token: string, _tx?: Transaction): Promise<Dispositivo | null> {
		const existente = this.porToken.get(token)
		if (!existente || existente.clienteId !== clienteId) return null

		this.porToken.delete(token)
		return existente
	}

	async doCliente(clienteId: string, _tx?: Transaction): Promise<Dispositivo[]> {
		return [...this.porToken.values()].filter(d => d.clienteId === clienteId)
	}

	async descartar(token: string, _tx?: Transaction): Promise<void> {
		this.porToken.delete(token)
	}

	async podarExcedentes(clienteId: string, limite: number): Promise<number> {
		const doCliente = [...this.porToken.values()].filter(d => d.clienteId === clienteId)
		const excedentes = doCliente.slice(limite)
		for (const d of excedentes) this.porToken.delete(d.token)
		return excedentes.length
	}
}
