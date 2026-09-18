import { randomUUID } from 'node:crypto'
import { injectable } from 'tsyringe-neo'
import {
	EventoDocumentoRepository,
	type EventoRegistrado,
	type RegistroDeEvento,
} from './EventoDocumentoRepository'

@injectable()
export class MockEventoDocumentoRepository extends EventoDocumentoRepository {
	private readonly eventos: EventoRegistrado[] = []

	async registrar(evento: RegistroDeEvento): Promise<EventoRegistrado> {
		const registrado: EventoRegistrado = { ...evento, id: randomUUID(), em: new Date() }
		this.eventos.push(registrado)
		return registrado
	}

	async listarPorDocumento(documentoId: string): Promise<EventoRegistrado[]> {
		return this.eventos
			.filter(evento => evento.documentoId === documentoId)
			.sort((a, b) => b.em.getTime() - a.em.getTime())
	}
}
