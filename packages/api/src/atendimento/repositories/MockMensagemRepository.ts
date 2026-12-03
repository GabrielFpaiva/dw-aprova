import { Mensagem } from '@atendimento/entities'
import { injectable } from 'tsyringe-neo'
import { MensagemRepository } from './MensagemRepository'

@injectable()
export class MockMensagemRepository extends MensagemRepository {
	/** Na ordem de gravação, como a coluna `ordem`. */
	private readonly registros: Mensagem[] = []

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
}
