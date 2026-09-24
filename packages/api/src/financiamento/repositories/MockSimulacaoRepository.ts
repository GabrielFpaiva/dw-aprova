import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { Simulacao } from '../entities'
import { SimulacaoRepository } from './SimulacaoRepository'
@injectable()
export class MockSimulacaoRepository extends SimulacaoRepository {
	private readonly registros = new Map<string, Simulacao>()
	async anexar(s: Simulacao) {
		if (this.registros.has(s.id.value)) throw new Error('simulação já anexada')
		const chave = s.pdf?.chave
		if (chave && [...this.registros.values()].some(o => o.pdf?.chave === chave))
			throw new BaseError('PDF_JA_USADO')
		this.registros.set(s.id.value, Simulacao.restore(s.toProps()))
	}
	async findById(id: string) {
		const s = this.registros.get(id)
		return s ? Simulacao.restore(s.toProps()) : null
	}
	async listarDoProcesso(id: string) {
		return [...this.registros.values()]
			.filter(s => s.toProps().processoId === id)
			.sort(
				(a, b) =>
					b.toProps().registradaEm.getTime() - a.toProps().registradaEm.getTime() ||
					b.id.value.localeCompare(a.id.value),
			)
			.map(s => Simulacao.restore(s.toProps()))
	}
	async vigenteDoProcesso(id: string) {
		return (await this.listarDoProcesso(id))[0] ?? null
	}
}
