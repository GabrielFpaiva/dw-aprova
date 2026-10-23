// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { AcaoDocumento, FinalidadeDownload } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	AcessoDocumentoRepository,
	DocumentoRepository,
	EventoDocumentoRepository,
} from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNoAlcance } from './carregarNoAlcance'

export const ListarEventosInputSchema = z.object({ id: z.uuid() })

export const EventoResumoSchema = z.object({
	id: z.string(),
	documentoId: z.string(),
	usuarioId: z.string(),
	acao: z.enum(AcaoDocumento),
	finalidade: z.enum(FinalidadeDownload).nullable(),
	descricao: z.string().nullable(),
	em: z.date(),
})

export const ListarEventosOutputSchema = z.object({ eventos: z.array(EventoResumoSchema) })

/**
 * A auditoria da C07: toda abertura e todo download de um documento, com a finalidade que
 * quem baixou declarou.
 *
 * Só `GERENTE` — a tela A12 promete que a finalidade declarada fica visível para o
 * Gerente, ninguém mais. `carregarNoAlcance` aqui não filtra nada de novo (o Gerente
 * sempre alcança), mas continua sendo ele quem confirma que o documento existe — o mesmo
 * `DOCUMENTO_NAO_ENCONTRADO` que o resto do módulo devolve para um id que não é de ninguém.
 */
@injectable()
export class ListarEventos extends Handler<
	typeof ListarEventosInputSchema,
	typeof ListarEventosOutputSchema
> {
	readonly name = 'listar_eventos'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = ListarEventosInputSchema
	readonly outputSchema = ListarEventosOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly eventos: EventoDocumentoRepository,
		private readonly acessos: AcessoDocumentoRepository,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		const { documento } = await carregarNoAlcance(
			this.documentos,
			this.negociacoes,
			this.clientes,
			this.acessos,
			this.preAnalises,
			input.id,
			usuario,
			ctx.tx,
		)

		const eventos = await this.eventos.listarPorDocumento(documento.id.value, ctx.tx)

		return { eventos }
	}
}
