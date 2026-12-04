import type { ApplicationErrors } from '@atendimento/errors'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { InstagramMessenger } from './InstagramMessenger'

/** Guarda o que enviaria e inventa o `message_id`. `falharNa(n)` faz a n-ésima chamada falhar, para o teste. */
@injectable()
export class MockInstagramMessenger extends InstagramMessenger {
	enviadas: { para: string; texto: string }[] = []
	private chamadas = 0
	private falha: number | null = null
	private detalhes: { recusada?: boolean } = {}

	async send(recipientId: string, text: string): Promise<string> {
		this.chamadas += 1
		if (this.chamadas === this.falha)
			throw new BaseError<ApplicationErrors>('FALHA_NO_ENVIO', { motivo: 'mock', ...this.detalhes })
		this.enviadas.push({ para: recipientId, texto: text })
		return `mid.mock.${this.chamadas}`
	}

	falharNa(chamada: number, detalhes: { recusada?: boolean } = {}): void {
		this.falha = chamada
		this.detalhes = detalhes
	}

	limpar(): void {
		this.enviadas = []
		this.chamadas = 0
		this.falha = null
	}
}
