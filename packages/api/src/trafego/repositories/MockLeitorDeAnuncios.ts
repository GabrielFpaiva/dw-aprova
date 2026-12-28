import { injectable } from 'tsyringe-neo'
import { LeitorDeAnuncios, type LeituraDaMeta } from './LeitorDeAnuncios'

/** Como a Meta: só devolve o gasto do dia pedido em diante. */
@injectable()
export class MockLeitorDeAnuncios extends LeitorDeAnuncios {
	resposta: LeituraDaMeta | Error = { campanhas: [], anuncios: [], gastos: [] }
	readonly pedidos: string[] = []

	async ler(desde: string): Promise<LeituraDaMeta> {
		this.pedidos.push(desde)
		if (this.resposta instanceof Error) throw this.resposta
		return { ...this.resposta, gastos: this.resposta.gastos.filter(g => g.dia >= desde) }
	}
}
