// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ETAPAS_COMERCIAIS, LeiturasDoHub, PASSOS_DA_JORNADA } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DetalheDoClienteInputSchema = z.object({ id: z.uuid() })

export const DetalheDoClienteOutputSchema = z.object({
	cliente: z.object({
		id: z.string(),
		nome: z.string(),
		cpf: z.string(),
		telefone: z.string().nullable(),
		desdeEm: z.date(),
		etapa: z.enum(ETAPAS_COMERCIAIS),
	}),
	contagem: z.object({
		interesses: z.number(),
		documentos: z.number(),
		visitas: z.number(),
		historico: z.number(),
	}),
	jornada: z.array(
		z.object({
			passo: z.enum(PASSOS_DA_JORNADA),
			estado: z.enum(['feito', 'atual', 'futuro']),
			em: z.date().nullable(),
			detalhe: z.string().nullable(),
		}),
	),
	responsaveis: z.array(z.object({ papel: z.enum(['CORRETOR', 'CORRESPONDENTE']), nome: z.string() })),
	unidade: z
		.object({
			empreendimentoId: z.string(),
			empreendimento: z.string(),
			bloco: z.string(),
			numero: z.string(),
			andar: z.number(),
			quartos: z.number(),
			metragem: z.string(),
			valor: z.string(),
			estado: z.string(),
		})
		.nullable(),
})

/** A04 · Cliente: a jornada única, do primeiro contato à entrega. */
@injectable()
export class DetalheDoCliente extends Handler<
	typeof DetalheDoClienteInputSchema,
	typeof DetalheDoClienteOutputSchema
> {
	readonly name = 'hub_detalhe_do_cliente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = DetalheDoClienteInputSchema
	readonly outputSchema = DetalheDoClienteOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input']): Promise<this['output']> {
		const detalhe = await this.leituras.detalheDoCliente(input.id)
		if (!detalhe) throw new BaseError('CLIENTE_NAO_ENCONTRADO', { id: input.id })
		return detalhe
	}
}
