import { Conversa } from '@atendimento/entities'
import type { Canal } from '@atendimento/enums'
import { injectable } from 'tsyringe-neo'
import { ConversaRepository, type PassagemParaAEquipe } from './ConversaRepository'

/** Copia na escrita e na leitura, como o `MockJornadaRepository`: mutação sem `save()` não aparece. */
const copiar = (conversa: Conversa): Conversa => Conversa.restore(conversa.props())

@injectable()
export class MockConversaRepository extends ConversaRepository {
	private readonly registros = new Map<string, Conversa>()

	async findById(id: string): Promise<Conversa | null> {
		const guardada = this.registros.get(id)
		return guardada ? copiar(guardada) : null
	}

	async findByContato(canal: Canal, contato: string): Promise<Conversa | null> {
		for (const conversa of this.registros.values()) {
			if (conversa.canal === canal && conversa.contato === contato) return copiar(conversa)
		}
		return null
	}

	async save(conversa: Conversa): Promise<void> {
		this.registros.set(conversa.id.value, copiar(conversa))
	}

	async abrirSeAusente(conversa: Conversa): Promise<boolean> {
		if (await this.findByContato(conversa.canal, conversa.contato)) return false
		await this.save(conversa)
		return true
	}

	/** O mock não tem auditoria: nada a reenviar. */
	async passagensDesde(): Promise<PassagemParaAEquipe[]> {
		return []
	}

	/** O mock não sabe de que cliente é o lead: só alcança o titular que é lead. */
	async apagarDoTitular(titular: { clienteId: string } | { leadId: string }): Promise<number> {
		if (!('leadId' in titular)) return 0
		const dele = [...this.registros].filter(([, conversa]) => conversa.leadId === titular.leadId)
		for (const [id] of dele) this.registros.delete(id)
		return dele.length
	}

	async apagar(id: string): Promise<void> {
		this.registros.delete(id)
	}
}
