import { Mensagem } from '@atendimento/entities'
import { AutorMensagem, type Canal } from '@atendimento/enums'
import { injectable } from 'tsyringe-neo'
import { MensagemRepository } from './MensagemRepository'

@injectable()
export class MockMensagemRepository extends MensagemRepository {
	/** Na ordem de gravação, como a coluna `ordem`. */
	private registros: Mensagem[] = []
	/** O `mid` do eco, pelo id da mensagem do bot (a coluna `eco_mid`). */
	private readonly ecos = new Map<string, string>()

	async registrar(mensagem: Mensagem): Promise<boolean> {
		const { idExterno } = mensagem
		if (idExterno && this.registros.some(m => m.idExterno === idExterno)) return false
		this.registros.push(Mensagem.restore(mensagem.props()))
		return true
	}

	async recentes(conversaId: string, limite: number): Promise<Mensagem[]> {
		return this.registros
			.filter(m => m.conversaId === conversaId)
			.slice(limite > 0 ? -limite : this.registros.length)
			.map(m => Mensagem.restore(m.props()))
	}

	async peloMid(conversaId: string, mid: string): Promise<{ id: string; autor: AutorMensagem } | null> {
		const achada = this.registros.find(
			m => m.conversaId === conversaId && (m.idExterno === mid || this.ecos.get(m.id) === mid),
		)
		return achada ? { id: achada.id, autor: achada.autor } : null
	}

	async doBotSemEco(conversaId: string, de: Date, ate: Date): Promise<Mensagem[]> {
		return this.registros.filter(
			m =>
				m.conversaId === conversaId &&
				m.autor === AutorMensagem.BOT &&
				!this.ecos.has(m.id) &&
				m.em >= de &&
				m.em <= ate,
		)
	}

	async casarComEco(id: string, mid: string): Promise<void> {
		if (!this.ecos.has(id)) this.ecos.set(id, mid)
	}

	async confirmarEnvio(id: string, mid: string): Promise<void> {
		this.registros = this.registros.map(m =>
			m.id === id && m.idExterno === null ? Mensagem.restore({ ...m.props(), idExterno: mid }) : m,
		)
	}

	async apagar(ids: string[]): Promise<void> {
		this.registros = this.registros.filter(m => !ids.includes(m.id))
	}

	async ultimaDaPessoa(conversaId: string): Promise<Date | null> {
		const daPessoa = this.registros.filter(
			m => m.conversaId === conversaId && m.autor === AutorMensagem.PESSOA,
		)
		return daPessoa.reduce<Date | null>((ultima, m) => (ultima && ultima >= m.em ? ultima : m.em), null)
	}

	async respostasDoBotDesde(conversaId: string, desde: Date): Promise<number> {
		const daConversa = this.registros.filter(m => m.conversaId === conversaId)
		return daConversa.filter(
			(m, i) =>
				m.autor === AutorMensagem.BOT && daConversa[i - 1]?.autor !== AutorMensagem.BOT && m.em >= desde,
		).length
	}

	/** O mock não sabe o canal da conversa: conta todas. */
	async daPessoaNosCanais(_canais: readonly Canal[], desde: Date): Promise<number> {
		return this.registros.filter(m => m.autor === AutorMensagem.PESSOA && m.em >= desde).length
	}

	async aguardandoResposta(desde: Date): Promise<string[]> {
		const ultimas = new Map<string, Mensagem>()
		for (const m of this.registros) ultimas.set(m.conversaId, m)
		return [...ultimas.values()]
			.filter(m => m.autor === AutorMensagem.PESSOA && m.em >= desde)
			.map(m => m.conversaId)
	}

	async apagarAntesDe(conversaId: string, antesDe: Date): Promise<number> {
		const antes = this.registros.length
		this.registros = this.registros.filter(m => m.conversaId !== conversaId || m.em >= antesDe)
		return antes - this.registros.length
	}

	async botJaDisse(conversaId: string, trecho: string): Promise<boolean> {
		return this.registros.some(
			m => m.conversaId === conversaId && m.autor === AutorMensagem.BOT && m.texto.includes(trecho),
		)
	}
}
