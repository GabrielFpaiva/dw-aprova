// biome-ignore lint/style/useImportType: token de DI em runtime
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { ultimaAcaoEntre } from '@shared/auditoria'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { EtapaProcesso } from '../enums'
import type { ApplicationErrors } from '../errors'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { conferirLevas } from './conferirLevas'
import { EtapaOutput, IdInput } from './schemas'

const Input = IdInput

/** As voltas da gerente que deixam a simulação de antes para trás: à simulação ou antes dela. */
const VOLTAS_QUE_PEDEM_SIMULACAO_NOVA = [
	EtapaProcesso.DOCUMENTOS_RECEBIDOS,
	EtapaProcesso.ANALISE_CREDITO,
	EtapaProcesso.SIMULACAO,
] as const
const Output = EtapaOutput

/**
 * O corretor mostrou a simulação ao cliente e ele aceitou (marco 2 da seção 3.1 da spec de
 * financiamento). O processo passa a `AGUARDANDO_ASSINATURA`: o formulário é assinado em papel e
 * volta ao correspondente, que então registra o envio à Caixa.
 *
 * Depois do "Refazer simulação" (task 87), o aceite espera a simulação nova: a volta deixa o processo em
 * `SIMULACAO` só com a antiga, que vale para os números que o banco acabou de mudar (review da #215).
 *
 * E espera a primeira leva completa (task 45, opção A, decidida pelo Gabriel em 12/10), pela mesma conta
 * da sinalização: depois do aceite não há volta à simulação (decisão 1 da supertask), e um documento
 * devolvido pode ser o de renda, que muda os números. Com o processo em `SIMULACAO`, faltar documento quer
 * dizer que algo mudou depois da sinalização: um devolvido, ou a renda que passou a pedir contracheque. A
 * segunda leva não entra aqui: é do envio ao banco (`RegistrarEnvioACaixa`).
 */
@injectable()
export class RegistrarAceiteDaSimulacao extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_aceite_da_simulacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output

	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly documentos: DocumentoRepository,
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
			// Com a linha travada pelo `carregarProcessoDoCliente`: a simulação nova não entra no meio.
			/**
			 * O "Voltar para…" da gerente até a simulação (ou antes dela) conta como o "Refazer simulação" (revisão da #441):
			 * a volta desfaz o aceite, e a simulação de antes ficou para os números de antes.
			 */
			const ultima = await ultimaAcaoEntre(
				['refazer_simulacao', 'registrar_simulacao'],
				'processo_caixa',
				p.id.value,
				tx,
				VOLTAS_QUE_PEDEM_SIMULACAO_NOVA,
			)
			if (ultima === 'refazer_simulacao' || ultima === 'forcar_etapa')
				throw new BaseError<ApplicationErrors>('SIMULACAO_NAO_REFEITA')
			// Fora da simulação quem responde é a entidade, com a transição inválida.
			// A primeira leva anexada e aprovada (tasks 45 e 105); sem a renda, a mesma recusa da sinalização.
			if (p.etapa === EtapaProcesso.SIMULACAO)
				await conferirLevas(
					this.clientes,
					this.documentos,
					{ clienteId, negociacaoId: p.negociacaoId.value, ate: 'PRIMEIRA' },
					tx,
				)
			p.registrarAceite(ctx.usuario!.id)
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				dados: { etapa: p.etapa },
			})
			return { etapa: p.etapa }
		})
	}
}
