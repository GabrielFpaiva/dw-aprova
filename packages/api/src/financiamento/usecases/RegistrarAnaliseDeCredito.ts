// biome-ignore lint/style/useImportType: token de DI em runtime
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoRepository } from '@documento/repositories'
import { MotivoDoFollowUp } from '@followup/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { FollowUpRepository } from '@followup/repositories'
import { agendarFollowUp } from '@followup/usecases/agendarFollowUp'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import { Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoStorage } from '@shared/storage'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import type { PrintDaAnalise } from '../entities'
import { EtapaProcesso, ResultadoAnaliseCredito } from '../enums'
import { conferirPrintDaAnalise } from '../objects/conferirPrintDaAnalise'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcesso, carregarProcessoDoCliente } from './carregarProcesso'
import { conferirLevas } from './conferirLevas'
import { EtapaOutput, IdInput } from './schemas'

/**
 * `condicao` só no condicionado; nos outros resultados vem ausente ou nula. O tamanho quem cobra é a
 * entidade (`CONDICAO_DO_CREDITO`), com `ANALISE_DE_CREDITO_INVALIDA`.
 *
 * `descricao` e `print` (task 96), em qualquer resultado, opcionais: o texto do correspondente e a
 * chave que `IniciarPrintDaAnalise` deu, com o arquivo já no storage. O tamanho da descrição é da
 * entidade (`DESCRICAO_DA_ANALISE`).
 */
const Input = IdInput.extend({
	resultado: z.enum(ResultadoAnaliseCredito),
	condicao: z.string().nullish(),
	descricao: z.string().nullish(),
	print: z.object({ chave: z.string() }).nullish(),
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
 * 67): texto livre pode falar do cliente, e a auditoria é append-only. Ela mora no processo. A descrição
 * e o print da task 96 também: o evento só diz se eles existem.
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
		private readonly storage: DocumentoStorage,
		private readonly clientes: ClienteRepository,
		private readonly documentos: DocumentoRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		let print: PrintDaAnalise | null = null
		if (input.print) {
			// O alcance antes do storage: fora dele, o erro é o mesmo de processo inexistente.
			const alcancado = await carregarProcesso(this.processos, this.negociacoes, input.id, ctx, true)
			// Chamada de rede, fora da transação — a mesma nota do `LiberarFormulario`.
			print = await conferirPrintDaAnalise(
				this.storage,
				alcancado.id.value,
				input.print.chave,
				await limiteDeArquivoVigenteMb(),
			)
		}
		return this.withTransaction(ctx, async tx => {
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			// A primeira leva aprovada pelo correspondente, qualquer que seja o resultado (task 105). Fora da
			// etapa, quem responde é a entidade, com a transição inválida.
			if (p.etapa === EtapaProcesso.DOCUMENTOS_RECEBIDOS)
				await conferirLevas(
					this.clientes,
					this.documentos,
					{ clienteId, negociacaoId: p.negociacaoId.value, ate: 'PRIMEIRA' },
					tx,
				)
			p.registrarAnaliseDeCredito(input.resultado, input.condicao ?? null, ctx.usuario!.id, {
				descricao: input.descricao ?? null,
				print,
			})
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
					// Só se há: o texto e o arquivo ficam no processo (task 96).
					comDescricao: p.credito?.descricao != null,
					comPrint: p.credito?.print != null,
					...(followUp ? { followUpId: followUp.followUpId, followUpNovo: followUp.novo } : {}),
				},
			})
			return { etapa: p.etapa }
		})
	}
}
