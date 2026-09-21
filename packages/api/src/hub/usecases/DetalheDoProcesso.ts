// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ETAPAS_DO_PROCESSO, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DetalheDoProcessoInputSchema = z.object({ id: z.uuid() })

export const DetalheDoProcessoOutputSchema = z.object({
	processo: z.object({
		id: z.string(),
		protocolo: z.string().nullable(),
		cliente: z.string(),
		unidade: z.string(),
		correspondente: z.string().nullable(),
		enviadoEm: z.date().nullable(),
		etapa: z.string(),
		naEtapaDesdeEm: z.date(),
	}),
	etapas: z.array(
		z.object({
			etapa: z.enum(ETAPAS_DO_PROCESSO),
			estado: z.enum(['feito', 'atual', 'futuro']),
			em: z.date().nullable(),
		}),
	),
	simulacao: z
		.object({
			registradaEm: z.date(),
			registradaPor: z.string(),
			valorUnidade: z.string(),
			rendaConsiderada: z.string(),
			entrada: z.string(),
			subsidio: z.string(),
			fgts: z.string(),
			valorFinanciado: z.string(),
			prazoMeses: z.number(),
			parcelaEstimada: z.string(),
		})
		.nullable(),
	documentos: z.array(
		z.object({ tipo: z.string(), situacao: z.enum(['AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO']) }),
	),
})

/** A08 · Processo Caixa: detalhe. */
@injectable()
export class DetalheDoProcesso extends Handler<
	typeof DetalheDoProcessoInputSchema,
	typeof DetalheDoProcessoOutputSchema
> {
	readonly name = 'hub_detalhe_do_processo'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = DetalheDoProcessoInputSchema
	readonly outputSchema = DetalheDoProcessoOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input']): Promise<this['output']> {
		const detalhe = await this.leituras.detalheDoProcesso(input.id)
		if (!detalhe) throw new BaseError('PROCESSO_NAO_ENCONTRADO', { id: input.id })
		return detalhe
	}
}
