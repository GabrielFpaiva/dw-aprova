import { PreAnalise } from '@pre-analise/entities'
import { injectable } from 'tsyringe-neo'
import { PreAnaliseRepository } from './PreAnaliseRepository'

/** Copia na escrita e na leitura, como o `MockJornadaRepository`: mutação sem `save()` não aparece na leitura. */
const copiar = (pa: PreAnalise): PreAnalise => PreAnalise.restore(pa.toProps())

const naOrdem = (a: PreAnalise, b: PreAnalise) =>
	a.abertaEm.getTime() - b.abertaEm.getTime() || a.id.value.localeCompare(b.id.value)

@injectable()
export class MockPreAnaliseRepository extends PreAnaliseRepository {
	private readonly registros = new Map<string, PreAnalise>()

	async findDoCliente(clienteId: string): Promise<PreAnalise | null> {
		for (const pa of this.registros.values()) {
			if (pa.clienteId.value === clienteId) return copiar(pa)
		}
		return null
	}

	async findDoClienteForUpdate(clienteId: string): Promise<PreAnalise | null> {
		return this.findDoCliente(clienteId)
	}

	async findByIdForUpdate(id: string): Promise<PreAnalise | null> {
		const pa = this.registros.get(id)
		return pa ? copiar(pa) : null
	}

	async findAbertasDoCorrespondente(correspondenteId: string): Promise<PreAnalise[]> {
		return [...this.registros.values()]
			.filter(pa => pa.aberta && pa.correspondenteId === correspondenteId)
			.sort(naOrdem)
			.map(copiar)
	}

	async contarAbertasPorCorrespondente(ids: string[]): Promise<Map<string, number>> {
		const carga = new Map(ids.map(id => [id, 0]))
		for (const pa of this.registros.values()) {
			const dono = pa.correspondenteId
			if (pa.aberta && dono !== null && carga.has(dono)) carga.set(dono, (carga.get(dono) ?? 0) + 1)
		}
		return carga
	}

	async orfanarAbertasDe(correspondenteId: string): Promise<PreAnalise[]> {
		const dele = [...this.registros.values()]
			.filter(pa => pa.aberta && pa.correspondenteId === correspondenteId)
			.sort(naOrdem)
		for (const pa of dele) {
			pa.ficarSemCorrespondente()
		}
		return dele.map(copiar)
	}

	async criarSeAusente(preAnalise: PreAnalise): Promise<boolean> {
		if (await this.findDoCliente(preAnalise.clienteId.value)) return false
		await this.save(preAnalise)
		return true
	}

	async save(preAnalise: PreAnalise): Promise<void> {
		this.registros.set(preAnalise.id.value, copiar(preAnalise))
	}
}
