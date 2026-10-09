import { PreferenciaAndar } from '@estoque/enums'
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNegociacaoNoAlcance } from './AvancarEtapa'

export const ObterNegociacaoInputSchema = z.object({ id: z.uuid() })
export const ObterNegociacaoOutputSchema = z.object({
	id: z.string(),
	clienteId: z.string(),
	/** O prédio e a preferência de andar (task 93); a unidade, só a negociação de antes. */
	empreendimentoId: z.string().nullable(),
	preferenciaAndar: z.enum(PreferenciaAndar).nullable(),
	unidadeId: z.string().nullable(),
	corretorId: z.string(),
	correspondenteId: z.string().nullable(),
	interesseId: z.string(),
	etapa: z.enum(EtapaNegociacao),
	encerradaEm: z.date().nullable(),
	motivoEncerramento: z.string().nullable(),
})

/** A visão integrada da tela 30. */
@injectable()
export class ObterNegociacao extends Handler<
	typeof ObterNegociacaoInputSchema,
	typeof ObterNegociacaoOutputSchema
> {
	readonly name = 'obter_negociacao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = ObterNegociacaoInputSchema
	readonly outputSchema = ObterNegociacaoOutputSchema

	constructor(private readonly negociacoes: NegociacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const negociacao = await carregarNegociacaoNoAlcance(
			this.negociacoes,
			input.id,
			ctx.usuario as AuthenticatedUser,
			ctx.tx,
		)

		return {
			id: negociacao.id.value,
			clienteId: negociacao.clienteId.value,
			...negociacao.alvo,
			corretorId: negociacao.corretorId.value,
			correspondenteId: negociacao.correspondenteId?.value ?? null,
			interesseId: negociacao.interesseId.value,
			etapa: negociacao.etapa,
			encerradaEm: negociacao.encerradaEm,
			motivoEncerramento: negociacao.motivoEncerramento,
		}
	}
}
