import { Jornada } from '@jornada/entities'
import { injectable } from 'tsyringe-neo'
import { JornadaRepository } from './JornadaRepository'

/**
 * Copia na escrita e na leitura, pelo mesmo caminho que o `DrizzleJornadaRepository` usa
 * para virar linha e voltar. Guardar o objeto vivo fazia o mock afirmar uma persistência
 * que o banco não daria: mutação sem `save()` aparecia na leitura seguinte, e o teste
 * passava por acidente.
 */
const copiar = (jornada: Jornada): Jornada =>
	Jornada.restore({
		id: jornada.id.value,
		clienteId: jornada.clienteId.value,
		estado: jornada.estado,
		documentosEnviados: jornada.documentosEnviados,
	})

@injectable()
export class MockJornadaRepository extends JornadaRepository {
	private readonly registros = new Map<string, Jornada>()

	async findById(id: string): Promise<Jornada | null> {
		const guardada = this.registros.get(id)
		return guardada ? copiar(guardada) : null
	}

	async findByClienteId(clienteId: string): Promise<Jornada | null> {
		for (const jornada of this.registros.values()) {
			if (jornada.clienteId.value === clienteId) return copiar(jornada)
		}
		return null
	}

	async save(jornada: Jornada): Promise<void> {
		this.registros.set(jornada.id.value, copiar(jornada))
	}

	async iniciarSeAusente(jornada: Jornada): Promise<boolean> {
		if (await this.findByClienteId(jornada.clienteId.value)) return false
		await this.save(jornada)
		return true
	}
}
