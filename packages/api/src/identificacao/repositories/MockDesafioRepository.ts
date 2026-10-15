import { DesafioDeIdentificacao, type DesafioProps } from '@identificacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { DesafioRepository } from './DesafioRepository'

@injectable()
export class MockDesafioRepository extends DesafioRepository {
	private readonly linhas = new Map<string, DesafioProps>()

	async save(desafio: DesafioDeIdentificacao, _tx?: Transaction): Promise<void> {
		this.linhas.set(desafio.id.value, desafio.props())
	}

	async findByIdForUpdate(id: string, _tx: Transaction): Promise<DesafioDeIdentificacao | null> {
		const p = this.linhas.get(id)
		return p ? DesafioDeIdentificacao.restore({ ...p }) : null
	}

	async enviosDesde(cpfHash: string, desde: Date, _tx?: Transaction): Promise<number> {
		return [...this.linhas.values()]
			.filter(p => p.cpfHash === cpfHash && p.enviadoEm !== null && p.enviadoEm >= desde)
			.reduce((soma, p) => soma + p.envios, 0)
	}
}
