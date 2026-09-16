import type { Unidade } from '@estoque/entities'
import type { UnidadeRepository } from '@estoque/repositories'
import type { ApplicationErrors } from '@negociacao/errors'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface MovimentoDeEstoque {
	usuarioId: string
	motivo: string
}

/**
 * Aplica a transição na entidade e grava, com histórico, na mesma transação.
 *
 * `updateState` compara o estado de origem dentro do `UPDATE`: se outra transação moveu a
 * unidade entre o `findById` e aqui, ele devolve `false` e nada acontece. A entidade
 * `Unidade` recusa a transição ilegal; este compare-and-set recusa a transição legal que
 * chegou tarde — as duas coisas são diferentes, e sem a segunda duas negociações
 * conseguiriam bloquear a mesma unidade em paralelo.
 *
 * Fica em `objects` porque `IniciarNegociacao`, `AvancarEtapa` e as duas decisões de
 * solicitação fazem exatamente isto. Copiar o bloco garantiria que uma delas esquecesse o
 * histórico.
 */
export async function moverUnidade(
	unidades: UnidadeRepository,
	unidade: Unidade,
	acao: (unidade: Unidade) => void,
	movimento: MovimentoDeEstoque,
	tx: Transaction,
): Promise<void> {
	const de = unidade.estado
	acao(unidade)

	const atualizada = await unidades.updateState(unidade.id.value, de, unidade.estado, null, tx)
	if (!atualizada) {
		throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
			unidadeId: unidade.id.value,
			de,
			para: unidade.estado,
		})
	}

	await unidades.saveHistorico(
		{
			unidadeId: unidade.id.value,
			de,
			para: unidade.estado,
			motivo: movimento.motivo,
			usuarioId: movimento.usuarioId,
		},
		tx,
	)
}
