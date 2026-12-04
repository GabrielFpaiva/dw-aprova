import { Mensagem } from '@atendimento/entities'
import { AutorMensagem } from '@atendimento/enums'
import { injectable } from 'tsyringe-neo'
import { MensagemRepository } from './MensagemRepository'

@injectable()
export class MockMensagemRepository extends MensagemRepository {
	/** Na ordem de gravação, como a coluna `ordem`. */
	private registros: Mensagem[] = []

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

	async doBotEntre(conversaId: string, texto: string, de: Date, ate: Date): Promise<boolean> {
		return this.registros.some(
			m =>
				m.conversaId === conversaId &&
				m.autor === AutorMensagem.BOT &&
				m.texto === texto &&
				m.em >= de &&
				m.em <= ate,
		)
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

	async aguardandoResposta(desde: Date): Promise<string[]> {
		const ultimas = new Map<string, Mensagem>()
		for (const m of this.registros) ultimas.set(m.conversaId, m)
		return [...ultimas.values()]
			.filter(m => m.autor === AutorMensagem.PESSOA && m.em >= desde)
			.map(m => m.conversaId)
	}
}
