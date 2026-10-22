// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { reavaliarPreAnalise } from '@pre-analise/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvisoDaPreAprovacao } from './AvisoDaPreAprovacao'
import {
	DecisaoComMotivoInputSchema,
	DecisaoComMotivoOutputSchema,
	decidirPreAprovacao,
} from './decidirPreAprovacao'

/**
 * A recusa explícita da pré-aprovação (task 29, frente 4, decisão 3): o corretor da carteira ou o Gerente, com
 * motivo, com a jornada em análise. O motivo fica na auditoria (é de lá que o detalhe o lê). O cliente vê o explorar
 * com a faixa da recusa (task 85) e recebe o e-mail (R7).
 *
 * No fecho, reavalia a pré-análise do correspondente (task 106.5, E-4): a jornada recusada a encerra, e quem perdeu o
 * acesso vai aos `dados` (E-12). A reavaliação fica aqui, e não em `decidirPreAprovacao`, que a liberação também usa.
 */
@injectable()
export class RecusarPreAprovacao extends Handler<
	typeof DecisaoComMotivoInputSchema,
	typeof DecisaoComMotivoOutputSchema
> {
	readonly name = 'recusar_pre_aprovacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = DecisaoComMotivoInputSchema
	readonly outputSchema = DecisaoComMotivoOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly aviso: AvisoDaPreAprovacao,
		private readonly documentos: DocumentoRepository,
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
		const { jornada, email } = await this.withTransaction(ctx, async tx => {
			// o estado de antes da recusa: a reavaliação lê a jornada já recusada (E-13)
			let estavaEmAnalise = false
			const r = await decidirPreAprovacao(
				{ clientes: this.clientes, jornadas: this.jornadas },
				input.clienteId,
				usuario,
				j => {
					estavaEmAnalise = j.estado === EstadoJornada.EM_ANALISE
					j.preAprovacaoRecusada()
				},
				tx,
			)
			const { correspondenteAntes, correspondenteDepois } = await reavaliarPreAnalise(
				{
					documentos: this.documentos,
					negociacoes: this.negociacoes,
					processosCaixa: this.processosCaixa,
					jornadas: this.jornadas,
					preAnalises: this.preAnalises,
					usuarios: this.usuarios,
					processosDoCorrespondente: this.processosDoCorrespondente,
				},
				input.clienteId,
				tx,
				new Date(),
				{ jornadaEstavaEmAnalise: estavaEmAnalise },
			)
			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: r.jornada.id.value,
				clienteId: input.clienteId,
				dados: { motivo: input.motivo, preAnalise: { correspondenteAntes, correspondenteDepois } },
			})
			return r
		})
		await this.aviso.enviar(email, 'RECUSADA')
		return { estado: jornada.estado }
	}
}
