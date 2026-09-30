import { Anotacao } from '@anotacao/entities'
import { injectable } from 'tsyringe-neo'
import { AnotacaoRepository } from './AnotacaoRepository'

/** Copia pelo `restore`, o mesmo caminho que o Drizzle percorre para virar linha e voltar. */
const copiar = (anotacao: Anotacao): Anotacao =>
	Anotacao.restore({
		id: anotacao.id.value,
		negociacaoId: anotacao.negociacaoId.value,
		texto: anotacao.texto,
		autorId: anotacao.autorId.value,
		autorPapel: anotacao.autorPapel,
		em: anotacao.em,
	})

@injectable()
export class MockAnotacaoRepository extends AnotacaoRepository {
	private readonly registros: Anotacao[] = []

	async save(anotacao: Anotacao): Promise<void> {
		this.registros.push(copiar(anotacao))
	}

	async daNegociacao(negociacaoId: string): Promise<Anotacao[]> {
		return this.registros
			.filter(a => a.negociacaoId.value === negociacaoId)
			.sort((a, b) => a.em.getTime() - b.em.getTime() || a.id.value.localeCompare(b.id.value))
			.map(copiar)
	}
}
