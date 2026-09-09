import { injectable } from 'tsyringe-neo'
import { RedistribuicaoRepository, type RegistroDeRedistribuicao } from './RedistribuicaoRepository'

@injectable()
export class MockRedistribuicaoRepository extends RedistribuicaoRepository {
	private readonly registros: RegistroDeRedistribuicao[] = []

	async registrar(movimentos: RegistroDeRedistribuicao[]): Promise<void> {
		this.registros.push(...movimentos)
	}

	async listarPorProcesso(processoId: string): Promise<RegistroDeRedistribuicao[]> {
		return this.registros.filter(registro => registro.processoId === processoId)
	}
}
