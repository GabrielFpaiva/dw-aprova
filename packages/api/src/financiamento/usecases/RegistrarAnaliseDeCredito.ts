import { MotivoDoFollowUp } from '@followup/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { FollowUpRepository } from '@followup/repositories'
import { agendarFollowUp } from '@followup/usecases/agendarFollowUp'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { ResultadoAnaliseCredito } from '../enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

/**
 * `condicao` só no condicionado; nos outros resultados vem ausente ou nula. O tamanho quem cobra é a
 * entidade (`CONDICAO_DO_CREDITO`), com `ANALISE_DE_CREDITO_INVALIDA`.
 */
const Input = IdInput.extend({
	resultado: z.enum(ResultadoAnaliseCredito),
	condicao: z.string().nullish(),
})
const Output = EtapaOutput

/** O resultado que não segue para a simulação e o motivo do follow-up que ele agenda. */
const MOTIVO_DO_FOLLOW_UP: Record<ResultadoAnaliseCredito, MotivoDoFollowUp | null> = {
	[ResultadoAnaliseCredito.APROVADO_30]: null,
	[ResultadoAnaliseCredito.APROVADO_25]: null,
	[ResultadoAnaliseCredito.RECUSADO]: MotivoDoFollowUp.CREDITO_RECUSADO,
	[ResultadoAnaliseCredito.CONDICIONADO]: MotivoDoFollowUp.CREDITO_CONDICIONADO,
}

/**
 * A análise de crédito (task 65, decisão 7 da reunião de 29/09), entre os documentos e a simulação.
 * Registra o Gerente ou o correspondente da negociação; o corretor não (403). O alcance é o de
 * `carregarProcessoDoCliente`, que lê o processo com trava (`FOR UPDATE`) na transação: o duplo clique
 * espera o primeiro e recebe `TRANSICAO_DE_PROCESSO_INVALIDA`.
 *
 * Aprovado leva à `ANALISE_CREDITO`, de onde a simulação segue; recusado e condicionado encerram o
 * processo em `CREDITO_NAO_APROVADO` e agendam o follow-up mensal do cliente (task 71), na mesma
 * transação, depois da trava do processo (`agendarFollowUp`). A negociação não muda: o corretor decide
 * com o cliente.
 *
 * **A condição não vai à auditoria**, pelo mesmo critério da observação do lead e da anotação (task
 * 67): texto livre pode falar do cliente, e a auditoria é append-only. Ela mora no processo.
 */
@injectable()
export class RegistrarAnaliseDeCredito extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_analise_de_credito'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRESPONDENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly followUps: FollowUpRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			p.registrarAnaliseDeCredito(input.resultado, input.condicao ?? null, ctx.usuario!.id)
			await this.processos.salvar(p, tx)
			const motivo = MOTIVO_DO_FOLLOW_UP[input.resultado]
			const followUp = motivo
				? await agendarFollowUp(
						this.followUps,
						{ clienteId, negociacaoId: p.negociacaoId.value, processoId: p.id.value, motivo },
						// o relógio depois das travas: o dia do próximo contato é o do registro
						new Date(),
						tx,
					)
				: null
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				dados: {
					etapa: p.etapa,
					resultado: input.resultado,
					...(followUp ? { followUpId: followUp.followUpId, followUpNovo: followUp.novo } : {}),
				},
			})
			return { etapa: p.etapa }
		})
	}
}
