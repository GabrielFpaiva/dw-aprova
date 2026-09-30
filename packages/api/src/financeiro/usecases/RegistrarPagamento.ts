import { FormaDePagamento } from '@financeiro/enums'
import { QUEM_REGISTRA_O_FINANCEIRO } from '@financeiro/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { FinanceiroRepository } from '@financeiro/repositories'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarFinanceiro } from './carregarFinanceiro'
import { DataDeNegocio, FinanceiroOutput, NegociacaoInput, Valor, vistaDoFinanceiro } from './schemas'

const Input = NegociacaoInput.extend({ pagoEm: DataDeNegocio, valor: Valor, forma: z.enum(FormaDePagamento) })

/**
 * `POST /negociacoes/:id/financeiro/pagamento` — o pagamento foi feito, com data, valor e forma.
 *
 * Registram o Gerente e o financeiro (decisão 10 da supertask de 29/09, task 68). Uma vez por etapa, na
 * ordem: pedir de novo, ou pular, é `TRANSICAO_DE_FINANCEIRO_INVALIDA` (409).
 */
@injectable()
export class RegistrarPagamento extends Handler<typeof Input, typeof FinanceiroOutput> {
	readonly name = 'registrar_pagamento'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_REGISTRA_O_FINANCEIRO
	readonly inputSchema = Input
	readonly outputSchema = FinanceiroOutput

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly financeiros: FinanceiroRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const { negociacao, financeiro } = await carregarFinanceiro(
				{ negociacoes: this.negociacoes, financeiros: this.financeiros },
				input.id,
				ctx.usuario as AuthenticatedUser,
				{ tx, paraRegistrar: true },
			)
			financeiro.registrarPagamento(input)
			await this.financeiros.salvar(financeiro, tx)

			const registrado = financeiro.toProps()
			await this.auditar(tx, ctx, {
				entidade: 'financeiro',
				entidadeId: financeiro.id.value,
				clienteId: negociacao.clienteId.value,
				dados: {
					etapa: registrado.etapa,
					valor: registrado.pagamentoValor as string,
					forma: registrado.pagamentoForma as string,
				},
			})
			return vistaDoFinanceiro(financeiro)
		})
	}
}
