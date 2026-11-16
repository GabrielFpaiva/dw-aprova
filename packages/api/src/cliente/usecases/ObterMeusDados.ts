import { TipoRenda } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthErrors } from '@shared/auth'
import { mascararCpfDoProprio } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ObterMeusDadosInputSchema = z.object({})
export const ObterMeusDadosOutputSchema = z.object({
	nome: z.string().nullable(),
	cpfMascarado: z.string(),
	email: z.string().nullable(),
	telefone: z.string().nullable(),
	renda: z.object({ tipo: z.enum(TipoRenda), valorMensalCentavos: z.number().nullable() }).nullable(),
})

/**
 * O Perfil do app (task 31, decisão 6): o que o próprio cliente informou. O CPF sai mascarado; o completo nunca volta
 * (é o dado que identifica a pessoa, e o app não precisa dele depois da entrada).
 */
@injectable()
export class ObterMeusDados extends Handler<
	typeof ObterMeusDadosInputSchema,
	typeof ObterMeusDadosOutputSchema
> {
	readonly name = 'obter_meus_dados'
	readonly auditoria = 'somente-leitura'
	/** Público no sentido de não exigir conta: quem chega aqui traz o token curto do app. */
	override readonly publico = true
	readonly inputSchema = ObterMeusDadosInputSchema
	readonly outputSchema = ObterMeusDadosOutputSchema

	constructor(private readonly clientes: ClienteRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const cliente = await this.clientes.findById(ctx.clienteId, ctx.tx)
		if (!cliente) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
		const p = cliente.props()
		return {
			nome: p.nome,
			cpfMascarado: mascararCpfDoProprio(p.cpf),
			email: p.email,
			telefone: p.telefone,
			renda: p.renda ? { tipo: p.renda.tipo, valorMensalCentavos: p.renda.valorMensalCentavos } : null,
		}
	}
}
