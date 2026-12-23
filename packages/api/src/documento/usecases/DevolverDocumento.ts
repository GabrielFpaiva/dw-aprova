// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AcessoDocumentoRepository, DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvisoDaPreAprovacao } from '@jornada/usecases/AvisoDaPreAprovacao'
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
import { depoisDaDecisaoNoOnboarding } from './decisaoNoOnboarding'

export const DevolverDocumentoInputSchema = z.object({ id: z.uuid(), motivo: z.string() })
export const DevolverDocumentoOutputSchema = z.object({
	situacao: z.enum(SituacaoDocumento),
	motivo: z.string(),
})

/**
 * O correspondente devolve o documento, com o motivo que vira tarefa para o corretor
 * corrigir. Devolvido é terminal — ver a nota em `Documento`: o reenvio nasce como um
 * documento novo, com a tentativa incrementada, e isso já é responsabilidade de
 * `IniciarAnexo`.
 *
 * A obrigatoriedade do motivo mora só em `Documento.devolver`, não aqui — repetir a
 * validação no usecase criaria duas fontes para a mesma regra.
 *
 * Documento do onboarding (task 106.5, E-8): com a jornada em EM_ANALISE, a devolução decide a pré-aprovação como a
 * do corretor, e o aviso ao cliente sai depois do commit, sem desfazer a decisão se falhar; depois, a pré-análise é
 * reavaliada (`depoisDaDecisaoNoOnboarding`).
 */
@injectable()
export class DevolverDocumento extends Handler<
	typeof DevolverDocumentoInputSchema,
	typeof DevolverDocumentoOutputSchema
> {
	readonly name = 'devolver_documento'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = DevolverDocumentoInputSchema
	readonly outputSchema = DevolverDocumentoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly acessos: AcessoDocumentoRepository,
		private readonly preAnalises: PreAnaliseRepository,
		private readonly jornadas: JornadaRepository,
		private readonly processosCaixa: ProcessoCaixaRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly processosDoCorrespondente: ProcessosDoCorrespondente,
		private readonly aviso: AvisoDaPreAprovacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		const { saida, decidido } = await this.withTransaction(ctx, async transaction => {
			const { documento } = await carregarNoAlcance(
				this.documentos,
				this.negociacoes,
				this.clientes,
				this.acessos,
				this.preAnalises,
				input.id,
				usuario,
				transaction,
				true,
			)

			documento.devolver(usuario.id, input.motivo)
			await this.documentos.save(documento, transaction)
			const decidido = await depoisDaDecisaoNoOnboarding(
				{
					documentos: this.documentos,
					negociacoes: this.negociacoes,
					clientes: this.clientes,
					jornadas: this.jornadas,
					processosCaixa: this.processosCaixa,
					preAnalises: this.preAnalises,
					usuarios: this.usuarios,
					processosDoCorrespondente: this.processosDoCorrespondente,
				},
				documento,
				transaction,
			)
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: documento.clienteId.value,
				dados: {
					tipo: documento.tipo,
					situacao: documento.situacao,
					motivo: documento.motivoDevolucao as string,
					// só o documento do onboarding decide a pré-aprovação e reavalia a pré-análise (E-12)
					...(decidido.preAnalise ? { desfecho: decidido.desfecho, preAnalise: decidido.preAnalise } : {}),
				},
			})

			return {
				saida: { situacao: documento.situacao, motivo: documento.motivoDevolucao as string },
				decidido,
			}
		})
		if (decidido.desfecho) await this.aviso.enviar(decidido.email, decidido.desfecho)
		return saida
	}
}
