// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository, RetornoCaixaRepository, SimulacaoRepository } from '../repositories'
import { carregarProcesso } from './carregarProcesso'
import { IdInput, ProcessoOutput, RetornoOutput, SimulacaoOutput, simulacaoParaSaida } from './schemas'

const Input = IdInput
const Output = z.object({
	processo: ProcessoOutput,
	simulacaoVigente: SimulacaoOutput.nullable(),
	simulacoes: z.array(SimulacaoOutput),
	retornos: z.array(RetornoOutput),
})
@injectable()
export class ObterProcesso extends Handler<typeof Input, typeof Output> {
	readonly name = 'obter_processo'
	readonly auditoria = 'somente-leitura'
	/**
	 * O corretor alcança os processos das negociações dele, para ver a simulação e o PDF (Gabriel, 23/09).
	 * Fora do recorte, `carregarProcesso` responde `PROCESSO_NAO_ENCONTRADO`, nunca 403. O Gerente vê
	 * todos, só leitura (Hub sem admin, decisão 11).
	 */
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly simulacoes: SimulacaoRepository,
		private readonly retornos: RetornoCaixaRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const contexto = { ...ctx, tx }
			const p = await carregarProcesso(this.processos, this.negociacoes, input.id, contexto)
			const simulacoes = await this.simulacoes.listarDoProcesso(p.id.value, tx)
			const retornos = await this.retornos.listarDoProcesso(p.id.value, tx)
			return {
				processo: p.toProps(),
				simulacaoVigente: simulacoes[0] ? simulacaoParaSaida(simulacoes[0]) : null,
				simulacoes: simulacoes.map(simulacaoParaSaida),
				retornos: retornos.map(r => r.toProps()),
			}
		})
	}
}
