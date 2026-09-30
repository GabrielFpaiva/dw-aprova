import { Financeiro } from '@financeiro/entities'
import { injectable } from 'tsyringe-neo'
import { FinanceiroRepository } from './FinanceiroRepository'

/** Copia pelo `restore`, o mesmo caminho que o Drizzle percorre para virar linha e voltar. */
const copiar = (f: Financeiro): Financeiro => Financeiro.restore(f.toProps())

@injectable()
export class MockFinanceiroRepository extends FinanceiroRepository {
	private readonly registros = new Map<string, Financeiro>()

	async daNegociacao(negociacaoId: string): Promise<Financeiro | null> {
		const achado = [...this.registros.values()].find(f => f.negociacaoId.value === negociacaoId)
		return achado ? copiar(achado) : null
	}

	async daNegociacaoTravado(negociacaoId: string): Promise<Financeiro | null> {
		return this.daNegociacao(negociacaoId)
	}

	/** Recusa o segundo da mesma negociação, como o índice único do banco. */
	async salvar(financeiro: Financeiro): Promise<void> {
		const outro = await this.daNegociacao(financeiro.negociacaoId.value)
		if (outro && !outro.id.equals(financeiro.id)) {
			throw new Error('financeiro_negociacao_unico: a negociação já tem registro financeiro')
		}
		this.registros.set(financeiro.id.value, copiar(financeiro))
	}
}
