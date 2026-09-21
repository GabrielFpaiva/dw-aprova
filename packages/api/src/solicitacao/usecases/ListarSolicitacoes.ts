import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarSolicitacoesInputSchema = PaginaSchema.extend({
	estado: z.enum(EstadoSolicitacao).optional(),
})

export const ListarSolicitacoesOutputSchema = z.object({
	solicitacoes: z.array(
		z.object({
			id: z.string(),
			negociacaoId: z.string(),
			tipo: z.enum(TipoSolicitacao),
			estado: z.enum(EstadoSolicitacao),
			motivo: z.string(),
			unidadeNovaId: z.string().nullable(),
			solicitanteId: z.string(),
			decisorId: z.string().nullable(),
			motivoDecisao: z.string().nullable(),
			criadaEm: z.date(),
			decididaEm: z.date().nullable(),
		}),
	),
})

/** A fila da tela 34 para o administrador; para o corretor, o que ele mesmo pediu. */
@injectable()
export class ListarSolicitacoes extends Handler<
	typeof ListarSolicitacoesInputSchema,
	typeof ListarSolicitacoesOutputSchema
> {
	readonly name = 'listar_solicitacoes'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListarSolicitacoesInputSchema
	readonly outputSchema = ListarSolicitacoesOutputSchema

	constructor(private readonly solicitacoes: SolicitacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		/**
		 * O `solicitanteId` do corretor vem do contexto, nunca da entrada: aceitar filtro de
		 * solicitante no query string deixaria um corretor ler a fila do outro.
		 */
		const escopo = usuario.papel === Papel.ADMIN_GERAL ? {} : { solicitanteId: usuario.id }

		const encontradas = await this.solicitacoes.findMany({ ...escopo, estado: input.estado }, input, ctx.tx)

		return {
			solicitacoes: encontradas.map(solicitacao => ({
				id: solicitacao.id.value,
				negociacaoId: solicitacao.negociacaoId.value,
				tipo: solicitacao.tipo,
				estado: solicitacao.estado,
				motivo: solicitacao.motivo,
				unidadeNovaId: solicitacao.unidadeNovaId?.value ?? null,
				solicitanteId: solicitacao.solicitanteId.value,
				decisorId: solicitacao.decisorId?.value ?? null,
				motivoDecisao: solicitacao.motivoDecisao,
				criadaEm: solicitacao.criadaEm,
				decididaEm: solicitacao.decididaEm,
			})),
		}
	}
}
