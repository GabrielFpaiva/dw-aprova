// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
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
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvisoDaPreAprovacao } from './AvisoDaPreAprovacao'
import { RevisaoDaPreAprovacaoOutputSchema, revisarNaPreAprovacao } from './revisarNaPreAprovacao'

export const ConferirDocumentoDaPreAprovacaoInputSchema = z.object({ id: z.uuid() })

/**
 * O corretor da carteira confere um documento da pré-aprovação do app (task 29, frente 4, R1). Conferir não é aprovar
 * (o Gabriel, sobre a #297, em 20/10): conta para liberar a pré-aprovação, e o documento segue `AGUARDANDO_REVISAO`
 * até o correspondente aprovar ou devolver. A leva inteira conferida libera a conta (`avaliarPreAprovacao`).
 */
@injectable()
export class ConferirDocumentoDaPreAprovacao extends Handler<
	typeof ConferirDocumentoDaPreAprovacaoInputSchema,
	typeof RevisaoDaPreAprovacaoOutputSchema
> {
	readonly name = 'conferir_documento_da_pre_aprovacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = ConferirDocumentoDaPreAprovacaoInputSchema
	readonly outputSchema = RevisaoDaPreAprovacaoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly aviso: AvisoDaPreAprovacao,
		private readonly negociacoes: NegociacaoRepository,
		private readonly processosCaixa: ProcessoCaixaRepository,
		private readonly preAnalises: PreAnaliseRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly processosDoCorrespondente: ProcessosDoCorrespondente,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const agora = new Date()
		const revisado = await this.withTransaction(ctx, async tx => {
			const r = await revisarNaPreAprovacao(
				{
					documentos: this.documentos,
					clientes: this.clientes,
					jornadas: this.jornadas,
					negociacoes: this.negociacoes,
					processosCaixa: this.processosCaixa,
					preAnalises: this.preAnalises,
					usuarios: this.usuarios,
					processosDoCorrespondente: this.processosDoCorrespondente,
				},
				input.id,
				usuario,
				d => d.conferirPeloCorretor(agora),
				tx,
			)
			await this.auditar(tx, ctx, {
				entidade: 'documento',
				entidadeId: r.documento.id.value,
				clienteId: r.documento.clienteId.value,
				dados: {
					tipo: r.documento.tipo,
					situacao: r.documento.situacao,
					desfecho: r.desfecho,
					preAnalise: r.preAnalise,
				},
			})
			return r
		})
		if (revisado.desfecho) await this.aviso.enviar(revisado.email, revisado.desfecho)
		return {
			situacao: revisado.documento.situacao,
			conferido: revisado.documento.conferidoPeloCorretorEm !== null,
			desfecho: revisado.desfecho,
		}
	}
}
