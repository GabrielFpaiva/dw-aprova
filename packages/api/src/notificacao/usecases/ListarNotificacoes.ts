// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NotificacaoRepository } from '@notificacao/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { TIPOS_NOTIFICACAO } from '@shared/notificacao'
import { BooleanoSchema, PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

const TipoSchema = z.enum(TIPOS_NOTIFICACAO)

export const ListarNotificacoesInputSchema = PaginaSchema.extend({
	naoLidas: BooleanoSchema.default(false),
	/** Lista separada por vírgula, porque chega na query string: `?tipos=RETORNO_DA_CAIXA,PROCESSO_PARADO`. */
	tipos: z
		.string()
		.transform(valor => valor.split(',').filter(Boolean))
		.pipe(z.array(TipoSchema))
		.optional(),
})

export const ListarNotificacoesOutputSchema = z.object({
	itens: z.array(
		z.object({
			id: z.string(),
			tipo: TipoSchema,
			titulo: z.string(),
			descricao: z.string(),
			entidade: z.string(),
			entidadeId: z.string(),
			clienteId: z.string().nullable(),
			lida: z.boolean(),
			criadaEm: z.date(),
		}),
	),
	contagem: z.object({
		total: z.number(),
		naoLidas: z.number(),
		porTipo: z.partialRecord(TipoSchema, z.number()),
		naoLidasPorTipo: z.partialRecord(TipoSchema, z.number()),
	}),
	limite: z.number(),
	offset: z.number(),
})

/**
 * `G02` · Central de notificações. A contagem ignora o filtro de propósito: as abas mostram o
 * total de cada uma enquanto a lista mostra a aba escolhida. Os agrupamentos da tela (Documentos,
 * Caixa, Solicitações) são do front, que soma `porTipo`.
 */
@injectable()
export class ListarNotificacoes extends Handler<
	typeof ListarNotificacoesInputSchema,
	typeof ListarNotificacoesOutputSchema
> {
	readonly name = 'listar_notificacoes'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = PAPEIS_INTERNOS
	readonly inputSchema = ListarNotificacoesInputSchema
	readonly outputSchema = ListarNotificacoesOutputSchema

	constructor(private readonly notificacoes: NotificacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const destinatarioId = ctx.usuario!.id
		const pagina = { limite: input.limite, offset: input.offset }
		const [itens, contagem] = await Promise.all([
			this.notificacoes.listar(
				destinatarioId,
				{ naoLidas: input.naoLidas, tipos: input.tipos },
				pagina,
				ctx.tx,
			),
			this.notificacoes.contar(destinatarioId, ctx.tx),
		])
		return { itens, contagem, ...pagina }
	}
}
