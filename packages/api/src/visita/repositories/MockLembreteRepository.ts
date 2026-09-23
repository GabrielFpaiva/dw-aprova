import { randomUUID } from 'node:crypto'
import { EstadoLembrete } from '@visita/enums'
import type { Lembrete, LembreteDevido } from '@visita/objects'
import { injectable } from 'tsyringe-neo'
import { LembreteRepository } from './LembreteRepository'

@injectable()
export class MockLembreteRepository extends LembreteRepository {
	private readonly fila: Lembrete[] = []

	async agendar(visitaId: string, lembretes: LembreteDevido[]): Promise<void> {
		for (const lembrete of lembretes) {
			this.fila.push({
				id: randomUUID(),
				visitaId,
				tipo: lembrete.tipo,
				enviarEm: lembrete.enviarEm,
				estado: EstadoLembrete.PENDENTE,
			})
		}
	}

	async cancelarPendentes(visitaId: string): Promise<void> {
		for (const lembrete of this.fila) {
			if (lembrete.visitaId === visitaId && lembrete.estado === EstadoLembrete.PENDENTE) {
				lembrete.estado = EstadoLembrete.CANCELADO
			}
		}
	}

	async reivindicar(lembreteId: string, _agora: Date, _limite: Date): Promise<boolean> {
		const lembrete = this.fila.find(l => l.id === lembreteId && l.estado === EstadoLembrete.PENDENTE)
		if (!lembrete) return false

		lembrete.estado = EstadoLembrete.ENVIANDO
		return true
	}

	async concluir(lembreteId: string): Promise<void> {
		const lembrete = this.fila.find(l => l.id === lembreteId && l.estado === EstadoLembrete.ENVIANDO)
		if (lembrete) lembrete.estado = EstadoLembrete.ENVIADO
	}

	async devolverParaFila(lembreteId: string): Promise<void> {
		const lembrete = this.fila.find(l => l.id === lembreteId && l.estado === EstadoLembrete.ENVIANDO)
		if (lembrete) lembrete.estado = EstadoLembrete.PENDENTE
	}

	/** Só para o teste montar fila sem passar por `agendar`. */
	semear(lembrete: Lembrete): void {
		this.fila.push(lembrete)
	}

	async pendentesDaVisita(visitaId: string): Promise<Lembrete[]> {
		return this.fila
			.filter(l => l.visitaId === visitaId && l.estado === EstadoLembrete.PENDENTE)
			.sort((a, b) => a.enviarEm.getTime() - b.enviarEm.getTime() || a.id.localeCompare(b.id))
			.map(l => ({ ...l }))
	}
}
