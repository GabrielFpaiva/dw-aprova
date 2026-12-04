import type { ApplicationErrors } from '@atendimento/errors'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { InstagramMessenger, type PerfilNoInstagram } from './InstagramMessenger'

/** Guarda o que enviaria e inventa o `message_id`. `falharNa(n)` faz a n-ésima chamada falhar, para o teste. */
@injectable()
export class MockInstagramMessenger extends InstagramMessenger {
	enviadas: { para: string; texto: string }[] = []
	private chamadas = 0
	private gancho: ((mid: string, texto: string) => Promise<unknown>) | null = null
	private falha: number | null = null
	private detalhes: { recusada?: boolean } = {}

	async send(recipientId: string, text: string): Promise<string> {
		this.chamadas += 1
		if (this.chamadas === this.falha)
			throw new BaseError<ApplicationErrors>('FALHA_NO_ENVIO', { motivo: 'mock', ...this.detalhes })
		this.enviadas.push({ para: recipientId, texto: text })
		const mid = `mid.mock.${this.chamadas}`
		await this.gancho?.(mid, text)
		return mid
	}

	falharNa(chamada: number, detalhes: { recusada?: boolean } = {}): void {
		this.falha = chamada
		this.detalhes = detalhes
	}

	/** Roda quando a mensagem já saiu e o `message_id` ainda não voltou: é quando o eco pode chegar antes. */
	aoEnviar(gancho: (mid: string, texto: string) => Promise<unknown>): void {
		this.gancho = gancho
	}

	/** O perfil que o Graph devolveria; `null` imita a falha (a pessoa bloqueou a DW). */
	perfilDoGraph: PerfilNoInstagram | null = { nome: 'Carla Mendes', username: 'carla.m' }

	async perfil(): Promise<PerfilNoInstagram | null> {
		return this.perfilDoGraph
	}

	limpar(): void {
		this.perfilDoGraph = { nome: 'Carla Mendes', username: 'carla.m' }
		this.gancho = null
		this.enviadas = []
		this.chamadas = 0
		this.falha = null
	}
}
