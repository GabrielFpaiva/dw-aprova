// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { LIMITE_MAXIMO, PaginaSchema } from '@shared/objects'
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
 * A fila de correções do corretor: documento `DEVOLVIDO` cuja negociação é dele.
 *
 * `Notificacao` não existe ainda — task `86e34a8w1` — e inventar uma fila paralela aqui
 * recriaria a taxonomia dupla que a auditoria de 08/09 desfez. O devolvido *é* a tarefa: lido
 * direto, por rota própria, sem aviso ativo (e-mail/push), que fica para quando
 * `Notificacao` nascer.
 *
 * `DocumentoRepository.findDevolvidosDasNegociacoes` recebe uma lista de ids de propósito:
 * o repositório de documento não conhece a tabela de negociação. Por isso este usecase
 * pergunta primeiro ao `NegociacaoRepository` quais são as negociações do corretor, e só
 * depois passa os ids adiante.
 */
@injectable()
export class ListarDevolvidosDoCorretor extends Handler<
	typeof ListarDevolvidosDoCorretorInputSchema,
	typeof ListarDevolvidosDoCorretorOutputSchema
> {
	readonly name = 'listar_devolvidos_do_corretor'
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

		/**
		 * Teto máximo, e não a página do pedido: o que se pagina aqui é a fila de devolvidos,
		 * não a lista de negociações do corretor — ela só serve para filtrar.
		 */
		const negociacoesDoCorretor = await this.negociacoes.findMany(
			{ tipo: 'DO_CORRETOR', corretorId: usuario.id },
			{ limite: LIMITE_MAXIMO, offset: 0 },
			ctx.tx,
		)
		const negociacaoIds = negociacoesDoCorretor.map(negociacao => negociacao.id.value)

		const devolvidos = await this.documentos.findDevolvidosDasNegociacoes(negociacaoIds, input, ctx.tx)

		return { documentos: devolvidos.map(paraResumo), limite: input.limite, offset: input.offset }
	}
}
