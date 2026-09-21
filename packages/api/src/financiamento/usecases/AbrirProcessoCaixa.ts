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

/** Cobrada duas vezes: antes do `INSERT`, pela mensagem, e depois da trava, pela verdade. */
function exigirEtapaQueAbreProcesso(estaAtiva: boolean, etapa: EtapaNegociacao): void {
	if (!estaAtiva) throw new BaseError('NEGOCIACAO_ENCERRADA', { etapa })
	if (etapa !== EtapaNegociacao.INICIADA && etapa !== EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { etapa })
}

const Input = z.object({ negociacaoId: z.uuid() })
const Output = IdOutput
@injectable()
export class AbrirProcessoCaixa extends Handler<typeof Input, typeof Output> {
	readonly name = 'abrir_processo_caixa'
	readonly auditoria = 'registra'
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
			exigirEtapaQueAbreProcesso(n.estaAtiva, n.etapa)
			const p = ProcessoCaixa.criar({ negociacaoId: n.id.value, abertoPor: ctx.usuario!.id })
			await this.processos.salvar(p, tx)
			/**
			 * A leitura de cima responde o 404 e o alcance com a mensagem certa, mas é `SELECT`
			 * cru: entre ela e este ponto um cancelamento aprovado pode ter commitado, soltado a
			 * unidade e escrito `CANCELADA`. Sem a trava, o avanço abaixo regravaria
			 * `FINANCIAMENTO_EM_ANDAMENTO` por cima — negociação viva, apartamento livre.
			 *
			 * A trava vem depois do `INSERT` de propósito. `RegistrarContratoAssinado` trava o
			 * processo antes da negociação; travar na ordem inversa aqui fecharia o ciclo de
			 * deadlock entre os dois. Negociação é sempre a última trava do financiamento.
			 */
			const travada = await this.negociacoes.findByIdTravada(n.id.value, tx)
			if (!travada) throw new BaseError('NEGOCIACAO_NAO_ENCONTRADA')
			exigirEtapaQueAbreProcesso(travada.estaAtiva, travada.etapa)
			if (travada.etapa === EtapaNegociacao.INICIADA)
				await this.avancarEtapa.peloFinanciamento(
					n.id.value,
					EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
					contexto,
				)
			// O `avancar_etapa` da negociação, quando houver, é gravado pelo `AvancarEtapa`, na mesma transação.
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: n.clienteId.value,
				dados: { etapa: p.etapa },
			})
			return { id: p.id.value }
		})
	}
}
