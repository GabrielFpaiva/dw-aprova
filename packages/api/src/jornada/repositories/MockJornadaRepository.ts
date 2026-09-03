import type { Jornada } from '@jornada/entities'
import { injectable } from 'tsyringe-neo'
import { JornadaRepository } from './JornadaRepository'

@injectable()
export class MockJornadaRepository extends JornadaRepository {
	private readonly registros = new Map<string, Jornada>()

	async findById(id: string): Promise<Jornada | null> {
		return this.registros.get(id) ?? null
	}

	async findByClienteId(clienteId: string): Promise<Jornada | null> {
		for (const jornada of this.registros.values()) {
			if (jornada.clienteId.value === clienteId) return jornada
		}
		return null
	}

	async save(jornada: Jornada): Promise<void> {
		this.registros.set(jornada.id.value, jornada)
	}
}
