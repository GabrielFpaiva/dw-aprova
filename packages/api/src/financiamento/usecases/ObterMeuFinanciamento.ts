import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { SITUACAO_NO_APP, SituacaoNoApp } from '../enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository, SimulacaoRepository } from '../repositories'

const Input = z.object({})
const Output = z.object({
	situacao: z.enum(SituacaoNoApp),
	valorUnidade: z.string().nullable(),
	entrada: z.string().nullable(),
	parcelaEstimada: z.string().nullable(),
	atualizadoEm: z.date(),
})
@injectable()
export class ObterMeuFinanciamento extends Handler<typeof Input, typeof Output> {
	readonly name = 'obter_meu_financiamento'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly simulacoes: SimulacaoRepository,
	) {
		super()
	}
	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError('NAO_AUTENTICADO')
		const processo = await this.processos.findAtivoDoCliente(ctx.clienteId, ctx.tx)
		if (!processo) throw new BaseError('PROCESSO_NAO_ENCONTRADO')
		const s = (await this.simulacoes.vigenteDoProcesso(processo.id.value, ctx.tx))?.toProps()
		return {
			situacao: s ? SITUACAO_NO_APP[processo.etapa] : SituacaoNoApp.EM_ANDAMENTO,
			valorUnidade: s?.valorUnidade ?? null,
			entrada: s?.entrada ?? null,
			parcelaEstimada: s?.parcelaEstimada ?? null,
			atualizadoEm: processo.toProps().atualizadoEm,
		}
	}
}
