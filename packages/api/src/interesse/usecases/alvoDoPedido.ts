import { EstadoUnidade, PreferenciaAndar } from '@estoque/enums'
import type { EmpreendimentoRepository, UnidadeRepository } from '@estoque/repositories'
import type { AlvoDoInteresse } from '@interesse/entities'
import type { ApplicationErrors } from '@interesse/errors'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { z } from 'zod'

/**
 * O que o pedido de interesse aponta (task 93, reunião de 08/10): o empreendimento com a preferência de
 * andar. A unidade é o pedido do site de antes, que continua no ar até a tela nova subir (a Vercel publica
 * antes do Render, e a API nova chega antes da tela nova).
 */
export const ALVO_DO_PEDIDO = {
	empreendimentoId: z.uuid().optional(),
	preferenciaAndar: z.enum(PreferenciaAndar).optional(),
	/** O pedido de antes; com o empreendimento e a preferência, é ignorado. */
	unidadeId: z.uuid().optional(),
}

type PedidoComAlvo = { empreendimentoId?: string; preferenciaAndar?: PreferenciaAndar; unidadeId?: string }

export const pedidoTemAlvo = (pedido: PedidoComAlvo): boolean =>
	(pedido.empreendimentoId !== undefined && pedido.preferenciaAndar !== undefined) ||
	pedido.unidadeId !== undefined

export const MENSAGEM_SEM_ALVO = 'informe o empreendimento e a preferência de andar'

/**
 * O alvo conferido. O empreendimento tem de estar publicado: é o que o app mostra, e pela API dava para
 * registrar interesse no que o Gerente ocultou (item 10 das decisões de 29/09). A unidade de antes segue a
 * regra de antes: publicada e disponível.
 */
export async function resolverAlvo(
	pedido: PedidoComAlvo,
	repositorios: { empreendimentos: EmpreendimentoRepository; unidades: UnidadeRepository },
	tx: Transaction,
): Promise<AlvoDoInteresse> {
	if (pedido.empreendimentoId !== undefined && pedido.preferenciaAndar !== undefined) {
		const empreendimento = await repositorios.empreendimentos.findById(pedido.empreendimentoId, tx)
		if (!empreendimento?.publicado) {
			throw new BaseError<ApplicationErrors>('EMPREENDIMENTO_INDISPONIVEL', {
				empreendimentoId: pedido.empreendimentoId,
			})
		}
		return { empreendimentoId: empreendimento.id.value, preferenciaAndar: pedido.preferenciaAndar }
	}
	const unidadeId = pedido.unidadeId as string
	const unidade = await repositorios.unidades.findAVenda(unidadeId, tx)
	if (!unidade || unidade.estado !== EstadoUnidade.DISPONIVEL) {
		throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId })
	}
	return { unidadeId: unidade.id.value, empreendimentoId: unidade.empreendimentoId.value }
}

/** O índice que recusou o segundo interesse vivo: o da unidade (o de antes) ou o do empreendimento (task 93). */
export const ehInteresseRepetido = (erro: unknown): boolean =>
	ehViolacaoDeUnicidade(erro, CONSTRAINT.INTERESSE_CLIENTE_UNIDADE_ATIVO_UNICO) ||
	ehViolacaoDeUnicidade(erro, CONSTRAINT.INTERESSE_CLIENTE_EMPREENDIMENTO_ATIVO_UNICO)
