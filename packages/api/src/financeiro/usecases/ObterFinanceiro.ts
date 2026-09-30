import { QUEM_VE_O_FINANCEIRO } from '@financeiro/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { FinanceiroRepository } from '@financeiro/repositories'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { carregarFinanceiro } from './carregarFinanceiro'
import { FinanceiroOutput, NegociacaoInput, vistaDoFinanceiro } from './schemas'

/**
 * `GET /negociacoes/:id/financeiro` — o pós-conformidade da negociação (task 68). Gerente e financeiro
 * leem qualquer um; o corretor, o da negociação dele; o correspondente, o da atribuída a ele. Fora
 * disso, ou antes da conformidade, 404 `FINANCEIRO_NAO_ENCONTRADO`. O cliente não lê (decisão 10).
 */
@injectable()
export class ObterFinanceiro extends Handler<typeof NegociacaoInput, typeof FinanceiroOutput> {
	readonly name = 'obter_financeiro'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = QUEM_VE_O_FINANCEIRO
	readonly inputSchema = NegociacaoInput
	readonly outputSchema = FinanceiroOutput

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly financeiros: FinanceiroRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const { financeiro } = await carregarFinanceiro(
			{ negociacoes: this.negociacoes, financeiros: this.financeiros },
			input.id,
			ctx.usuario as AuthenticatedUser,
		)
		return vistaDoFinanceiro(financeiro)
	}
}
