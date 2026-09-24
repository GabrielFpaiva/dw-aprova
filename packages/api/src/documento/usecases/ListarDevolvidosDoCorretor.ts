// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { DocumentoResumoSchema, paraResumo } from './ListarDocumentosDoCliente'

export const ListarDevolvidosDoCorretorInputSchema = PaginaSchema
export const ListarDevolvidosDoCorretorOutputSchema = z.object({
	documentos: z.array(DocumentoResumoSchema),
	limite: z.number(),
	offset: z.number(),
})

/**
 * A fila de correções do corretor: documento `DEVOLVIDO` **em aberto** das negociações dele e,
 * sem negociação (onboarding), dos clientes com negociação ativa dele. Em aberto é o que ainda
 * não foi reanexado — ver `DocumentoRepository.findDevolvidosEmAberto`.
 *
 * O repositório de documento não conhece a tabela de negociação, então este usecase pergunta
 * primeiro a `NegociacaoRepository` quais são as negociações e os clientes do corretor, e só
 * depois passa o recorte adiante.
 *
 * `findIdsDoCorretor` não pagina — a fila é a promessa de que nada some em silêncio: um
 * corretor com muitas negociações na história não pode perder devolvido de fila sem erro
 * nenhum. O que pagina é `input`, na chamada ao repositório de documento.
 *
 * O aviso ativo, que este comentário antes dizia que não existia, nasceu na fase 1B:
 * `devolver_documento` avisa o corretor (`shared/notificacao/regras.ts`).
 */
@injectable()
export class ListarDevolvidosDoCorretor extends Handler<
	typeof ListarDevolvidosDoCorretorInputSchema,
	typeof ListarDevolvidosDoCorretorOutputSchema
> {
	readonly name = 'listar_devolvidos_do_corretor'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = ListarDevolvidosDoCorretorInputSchema
	readonly outputSchema = ListarDevolvidosDoCorretorOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		const recorte = {
			negociacaoIds: await this.negociacoes.findIdsDoCorretor(usuario.id, ctx.tx),
			clienteIdsDoOnboarding: await this.negociacoes.findClienteIdsComNegociacaoAtiva(
				{ tipo: 'DO_CORRETOR', corretorId: usuario.id },
				ctx.tx,
			),
		}
		const devolvidos = await this.documentos.findDevolvidosEmAberto(recorte, input, ctx.tx)

		return { documentos: devolvidos.map(paraResumo), limite: input.limite, offset: input.offset }
	}
}
