import type { ApplicationErrors } from '@interesse/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeituraDoInteresseNoApp } from '@interesse/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ObterMeuInteresseInputSchema = z.object({})
export const ObterMeuInteresseOutputSchema = z.object({
	empreendimentoId: z.string(),
	empreendimentoNome: z.string(),
	bairro: z.string(),
	enviadoEm: z.date(),
})

/**
 * A Minha compra do cliente sem negociação (task 31, decisão 7): o interesse aberto mais recente. O cliente não
 * aprovado registra interesse e a negociação não começa (regra da 29), então é aqui que ele se vê.
 */
@injectable()
export class ObterMeuInteresse extends Handler<
	typeof ObterMeuInteresseInputSchema,
	typeof ObterMeuInteresseOutputSchema
> {
	readonly name = 'obter_meu_interesse'
	readonly auditoria = 'somente-leitura'
	/** Público no sentido de não exigir conta: quem chega aqui traz o token curto do app. */
	override readonly publico = true
	readonly inputSchema = ObterMeuInteresseInputSchema
	readonly outputSchema = ObterMeuInteresseOutputSchema

	constructor(private readonly leitura: LeituraDoInteresseNoApp) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const interesse = await this.leitura.ultimoAberto(ctx.clienteId, ctx.tx)
		if (!interesse) throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ENCONTRADO')
		return interesse
	}
}
