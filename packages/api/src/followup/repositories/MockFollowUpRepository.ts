import { FollowUp } from '@followup/entities'
import { injectable } from 'tsyringe-neo'
import { FollowUpRepository } from './FollowUpRepository'

const copiar = (f: FollowUp): FollowUp => FollowUp.restore(f.toProps())

/**
 * Em memória. O "retomado" e o corretor são regras de leitura sobre outras tabelas (`regras.ts`): aqui o
 * teste os diz (`retomados`, `donos`).
 */
@injectable()
export class MockFollowUpRepository extends FollowUpRepository {
	private readonly registros = new Map<string, FollowUp>()
	readonly retomados = new Set<string>()
	readonly donos = new Map<string, string>()

	async findById(id: string): Promise<FollowUp | null> {
		const achado = this.registros.get(id)
		return achado ? copiar(achado) : null
	}

	async findByIdTravado(id: string): Promise<FollowUp | null> {
		return this.findById(id)
	}

	async ativoDoClienteTravado(clienteId: string): Promise<FollowUp | null> {
		const achado = [...this.registros.values()].find(f => f.clienteId === clienteId && f.estaAtivo)
		return achado ? copiar(achado) : null
	}

	async travarClienteParaAgendar(): Promise<void> {}

	/** Recusa o segundo ativo do mesmo cliente, como o índice único parcial do banco. */
	async salvar(followUp: FollowUp): Promise<void> {
		const outro = await this.ativoDoClienteTravado(followUp.clienteId)
		if (followUp.estaAtivo && outro && !outro.id.equals(followUp.id)) {
			throw new Error('follow_up_ativo_do_cliente: o cliente já tem follow-up ativo')
		}
		this.registros.set(followUp.id.value, copiar(followUp))
	}

	async retomado(id: string): Promise<boolean> {
		return this.retomados.has(id)
	}

	async donoDe(id: string): Promise<string | null> {
		return this.donos.get(id) ?? null
	}

	todos(): FollowUp[] {
		return [...this.registros.values()].map(copiar)
	}
}
