import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { AvancarEtapa } from '@negociacao/usecases'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases/AvancarEtapa'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { ProcessoCaixa } from '../entities'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { IdOutput } from './schemas'

const Input = z.object({ negociacaoId: z.uuid() })
const Output = IdOutput
@injectable()
export class AbrirProcessoCaixa extends Handler<typeof Input, typeof Output> {
	readonly name = 'AbrirProcessoCaixa'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly avancarEtapa: AvancarEtapa,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const contexto = { ...ctx, tx }
			const n = await carregarNegociacaoNoAlcance(this.negociacoes, input.negociacaoId, ctx.usuario!, tx)
			if (!n.estaAtiva) throw new BaseError('NEGOCIACAO_ENCERRADA')
			if (!['INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO'].includes(n.etapa))
				throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA')
			const p = ProcessoCaixa.criar({ negociacaoId: n.id.value, abertoPor: ctx.usuario!.id })
			await this.processos.salvar(p, tx)
			if (n.etapa === EtapaNegociacao.INICIADA)
				await this.avancarEtapa.peloFinanciamento(
					n.id.value,
					EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
					contexto,
				)
			return { id: p.id.value }
		})
	}
}
