import type { ApplicationErrors } from '@conducao/errors'
import { PAPEL_DO_GERENTE } from '@conducao/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { MotivoDoFollowUp } from '@followup/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { FollowUpRepository } from '@followup/repositories'
import { agendarFollowUp } from '@followup/usecases/agendarFollowUp'
import { EtapaNegociacao } from '@negociacao/enums'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import { prazosVigentes } from '@regra/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const CancelarNegociacaoInputSchema = z.object({
	id: z.uuid(),
	motivo: z.string().trim().min(1).max(500),
	/**
	 * A desistência foi pelo valor da parcela (decisão 13 da supertask de 29/09): o cliente entra no
	 * follow-up mensal (task 71). Ausente é falso — o site de antes não manda.
	 */
	desistenciaPelaParcela: z.boolean().optional(),
})

export const CancelarNegociacaoOutputSchema = z.object({
	etapa: z.enum(EtapaNegociacao),
	/** O processo da Caixa encerrado como desistência nesta mesma transação, quando havia um vivo. */
	processoEncerradoId: z.string().nullable(),
	/**
	 * O follow-up do cliente, quando a desistência foi pela parcela: o agendado agora, ou o vivo que ele já
	 * tinha. Sem a marca, null. O site confere a presença do campo para saber que a API o agendou.
	 */
	followUpId: z.string().nullable(),
	/** Falso quando o cliente já tinha um follow-up vivo, que continua. Sem a marca, null. */
	followUpNovo: z.boolean().nullable(),
	/**
	 * O dia do próximo contato (`aaaa-mm-dd`) do follow-up da resposta — o do vivo, quando ele continua com
	 * a data dele. A tela diz esta data, não "em 30 dias" (review da #191). Sem a marca, null.
	 */
	proximoContatoEm: z.string().nullable(),
})

/**
 * Decisões 7 e 7a da spec `2026-09-23-hub-sem-admin-design.md`. O corretor cancela até o
 * financiamento. Depois do contrato assinado, desfazer contrato no banco não é gesto de corretor:
 * ele avisa (`AvisarDesistencia`) e quem cancela é o Gerente. Nas etapas do corretor o Gerente não
 * cancela — é trabalho de quem está com o cliente. A entidade aceita cancelar em qualquer etapa
 * ativa; a restrição mora aqui.
 */
const ETAPAS_EM_QUE_CANCELA = {
	CORRETOR: new Set([EtapaNegociacao.INICIADA, EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO]),
	GERENTE: new Set([EtapaNegociacao.CONTRATO_ASSINADO]),
} as const satisfies Record<string, ReadonlySet<EtapaNegociacao>>

function exigirEtapaEmQueCancela(papel: Papel, etapa: EtapaNegociacao): void {
	const etapas: ReadonlySet<EtapaNegociacao> =
		papel === Papel.CORRETOR ? ETAPAS_EM_QUE_CANCELA.CORRETOR : ETAPAS_EM_QUE_CANCELA.GERENTE
	if (!etapas.has(etapa)) {
		throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_CANCELAMENTO', { etapa, papel })
	}
}

/**
 * Cancelar a negociação: encerra com o motivo e o prazo de acesso da G05 de agora, devolve a
 * unidade ao estoque, encerra o processo vivo da Caixa como desistência e, na desistência pela parcela,
 * agenda o follow-up mensal do cliente (task 71), tudo numa transação. O
 * aviso ao correspondente sai do evento de auditoria (`shared/notificacao/regras.ts`).
 */
@injectable()
export class CancelarNegociacao extends Handler<
	typeof CancelarNegociacaoInputSchema,
	typeof CancelarNegociacaoOutputSchema
> {
	readonly name = 'cancelar_negociacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, PAPEL_DO_GERENTE] as const
	readonly inputSchema = CancelarNegociacaoInputSchema
	readonly outputSchema = CancelarNegociacaoOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
		private readonly processos: ProcessoCaixaRepository,
		private readonly followUps: FollowUpRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			/** Alcance primeiro, sem trava: fora da carteira responde 404 antes de travar qualquer linha. */
			const lida = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, transaction)

			/**
			 * Na desistência pela parcela o follow-up vai trancar o cliente (`FOR KEY SHARE`, pela chave
			 * estrangeira do `INSERT`). A trava vem **antes de todas**: quem abre a negociação nova do mesmo
			 * cliente o trava `FOR UPDATE` (`exigirCreditoLiberado`) e então espera o índice da negociação viva
			 * e a unidade, que este cancelamento segura; tomada no fim, fechava o ciclo (review da #191).
			 * Ordem: cliente → processo → negociação → unidade → follow-up.
			 */
			if (input.desistenciaPelaParcela) {
				await this.followUps.travarClienteParaAgendar(lida.clienteId.value, transaction)
			}

			/**
			 * Ordem das travas: **processo antes da negociação**, a do financiamento
			 * (`AbrirProcessoCaixa` trava a negociação depois do `INSERT` do processo;
			 * `RegistrarContratoAssinado` trava o processo e depois a negociação). Travar na ordem
			 * inversa fecharia o ciclo de deadlock com o registro do contrato. `findById` com
			 * transação é `SELECT ... FOR UPDATE`.
			 */
			const vivo = await this.processos.findVivoDaNegociacao(lida.id.value, transaction)
			const processo = vivo ? await this.processos.findById(vivo.id.value, transaction) : null

			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.id,
				usuario,
				transaction,
				true,
			)
			if (!negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}
			exigirEtapaEmQueCancela(usuario.papel, negociacao.etapa)

			/**
			 * Um processo aberto entre a leitura de cima e a trava da negociação não foi travado por
			 * nós, e travá-lo agora inverteria a ordem. Cancelar deixando-o vivo seria negociação
			 * cancelada com processo na fila da Caixa; então recusa, e a nova tentativa já o encontra
			 * na primeira leitura (`CancelarNegociacao.corrida.test.ts`).
			 */
			const vivoAgora = await this.processos.findVivoDaNegociacao(negociacao.id.value, transaction)
			if (vivoAgora && vivoAgora.id.value !== processo?.id.value) {
				throw new BaseError<ApplicationErrors>('PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO', {
					processoId: vivoAgora.id.value,
				})
			}

			const de = negociacao.etapa
			const { acessoAposFimDias } = await prazosVigentes(transaction)
			negociacao.cancelar(input.motivo, acessoAposFimDias)

			// Só a negociação de antes da task 93 tirou uma unidade do estoque; a nova não tem o que devolver.
			if (negociacao.unidadeId) {
				const unidadeId = negociacao.unidadeId.value
				const unidade = await this.unidades.findById(unidadeId, transaction)
				if (!unidade) throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId })
				await moverUnidade(
					this.unidades,
					unidade,
					u => u.cancelarNegociacao(),
					{ usuarioId: usuario.id, motivo: 'negociação cancelada' },
					transaction,
				)
			}
			await this.negociacoes.save(negociacao, transaction)

			let processoEncerradoId: string | null = null
			if (processo?.estaVivo) {
				processo.cancelar()
				await this.processos.salvar(processo, transaction)
				processoEncerradoId = processo.id.value
			}

			/** Depois das travas do cliente, do processo e da negociação: o follow-up é a última linha travada. */
			const followUp = input.desistenciaPelaParcela
				? await agendarFollowUp(
						this.followUps,
						{
							clienteId: negociacao.clienteId.value,
							negociacaoId: negociacao.id.value,
							processoId: null,
							motivo: MotivoDoFollowUp.DESISTENCIA_PELA_PARCELA,
						},
						new Date(),
						transaction,
					)
				: null

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: {
					de,
					para: negociacao.etapa,
					motivo: input.motivo,
					processoId: processoEncerradoId,
					...(followUp ? { followUpId: followUp.followUpId, followUpNovo: followUp.novo } : {}),
				},
			})

			return {
				etapa: negociacao.etapa,
				processoEncerradoId,
				followUpId: followUp?.followUpId ?? null,
				followUpNovo: followUp?.novo ?? null,
				proximoContatoEm: followUp?.proximoContatoEm ?? null,
			}
		})
	}
}
