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
 * O Gerente libera a pré-aprovação recusada depois da conversa (task 29, frente 4, R3: a 05J promete "a conta fica
 * disponível depois dessa conversa"). Só o Gerente, com motivo, com a jornada recusada: vai a `CONTA_LIBERADA`, e o
 * cliente recebe o e-mail (R7).
 *
 * No fecho, reavalia a pré-análise do correspondente (task 106.5, E-4): com documento do onboarding aguardando, ela
 * reabre, com o mesmo correspondente se ele segue ativo e disponível, senão escolhendo; quem ganhou o acesso vai aos
 * `dados` (E-12).
 */
@injectable()
export class LiberarPreAprovacaoRecusada extends Handler<
	typeof DecisaoComMotivoInputSchema,
	typeof DecisaoComMotivoOutputSchema
> {
	readonly name = 'liberar_pre_aprovacao_recusada'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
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
			// o estado de antes da liberação (RECUSADA, por isso nunca em análise): a opção vale para a regra de nascer
			let estavaEmAnalise = false
			const r = await decidirPreAprovacao(
				{ clientes: this.clientes, jornadas: this.jornadas },
				input.clienteId,
				usuario,
				j => {
					estavaEmAnalise = j.estado === EstadoJornada.EM_ANALISE
					j.liberadaDepoisDaRecusa()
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
		await this.aviso.enviar(email, 'LIBERADA')
		return { estado: jornada.estado }
	}
}
