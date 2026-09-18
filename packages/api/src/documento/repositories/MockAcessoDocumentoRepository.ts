import { randomUUID } from 'node:crypto'
import { injectable } from 'tsyringe-neo'
import { AcessoDocumentoRepository, type NovaConcessao } from './AcessoDocumentoRepository'

interface ConcessaoGravada extends NovaConcessao {
	readonly id: string
}

@injectable()
export class MockAcessoDocumentoRepository extends AcessoDocumentoRepository {
	private readonly concessoes: ConcessaoGravada[] = []

	async conceder(concessao: NovaConcessao): Promise<void> {
		this.concessoes.push({ ...concessao, id: randomUUID() })
	}

	async temConcessaoViva(negociacaoId: string, usuarioId: string, agora: Date): Promise<boolean> {
		return this.concessoes.some(
			concessao =>
				concessao.negociacaoId === negociacaoId &&
				concessao.concedidoA === usuarioId &&
				concessao.expiraEm.getTime() > agora.getTime(),
		)
	}
}
