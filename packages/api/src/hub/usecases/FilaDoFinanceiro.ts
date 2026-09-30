import { EtapaFinanceiro, ORDEM_DO_FINANCEIRO } from '@financeiro/enums'
import { QUEM_REGISTRA_O_FINANCEIRO } from '@financeiro/objects'
import { FinanceiroOutput } from '@financeiro/usecases/schemas'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const FilaDoFinanceiroInputSchema = z.object({
	/** Sem etapa, os em aberto: todos menos o encerrado. */
	etapa: z.enum(EtapaFinanceiro).optional(),
})

const ABAS = ['EM_ABERTO', ...ORDEM_DO_FINANCEIRO] as const

export const FilaDoFinanceiroOutputSchema = z.object({
	/** Cada aba conta o que a lista dela mostra, sem o corte de linhas. */
	contagem: z.object(
		Object.fromEntries(ABAS.map(aba => [aba, z.number()])) as Record<(typeof ABAS)[number], z.ZodNumber>,
	),
	itens: z.array(
		z.object({
			negociacao: z.object({
				id: z.string(),
				clienteId: z.string(),
				cliente: z.string(),
				/** "Reserva do Vale · T2 · 704" */
				unidade: z.string(),
				corretor: z.string(),
			}),
			financeiro: FinanceiroOutput,
		}),
	),
})

/**
 * `GET /financeiros?etapa=` · a fila de quem registra o pós-conformidade (task 69): o Gerente e o
 * financeiro, os mesmos que registram (`QUEM_REGISTRA_O_FINANCEIRO`). Cada item tem a negociação
 * (cliente, unidade, corretor) e o financeiro na forma de `GET /negociacoes/:id/financeiro`, e a tela
 * registra a próxima etapa pelas rotas do módulo. A negociação cancelada depois da conformidade fica de
 * fora: o financeiro dela não anda (`NEGOCIACAO_ENCERRADA`), e seria um item sem ação.
 */
@injectable()
export class FilaDoFinanceiro extends Handler<
	typeof FilaDoFinanceiroInputSchema,
	typeof FilaDoFinanceiroOutputSchema
> {
	readonly name = 'hub_fila_do_financeiro'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = QUEM_REGISTRA_O_FINANCEIRO
	readonly inputSchema = FilaDoFinanceiroInputSchema
	readonly outputSchema = FilaDoFinanceiroOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected handle(input: this['input']): Promise<this['output']> {
		return this.leituras.filaDoFinanceiro(input.etapa)
	}
}
