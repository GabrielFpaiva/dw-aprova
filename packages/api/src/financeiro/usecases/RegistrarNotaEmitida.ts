import { NUMERO_DA_NOTA } from '@financeiro/entities'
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

const Input = NegociacaoInput.extend({
	numero: z.string().trim().min(1).max(NUMERO_DA_NOTA.maximo),
	emitidaEm: DataDeNegocio,
	valor: Valor,
})

/**
 * `POST /negociacoes/:id/financeiro/nota` — a nota foi emitida, com número, data e valor. O PDF dela entra na task 69.
 *
 * Registram o Gerente e o financeiro (decisão 10 da supertask de 29/09, task 68). Uma vez por etapa, na
 * ordem: pedir de novo, ou pular, é `TRANSICAO_DE_FINANCEIRO_INVALIDA` (409).
 */
@injectable()
export class RegistrarNotaEmitida extends Handler<typeof Input, typeof FinanceiroOutput> {
	readonly name = 'registrar_nota_emitida'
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
			financeiro.registrarNota(input)
			await this.financeiros.salvar(financeiro, tx)

			const registrado = financeiro.toProps()
			await this.auditar(tx, ctx, {
				entidade: 'financeiro',
				entidadeId: financeiro.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { etapa: registrado.etapa, valor: registrado.notaValor as string },
			})
			return vistaDoFinanceiro(financeiro)
		})
	}
}
