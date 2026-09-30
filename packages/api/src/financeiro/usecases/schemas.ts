import type { Financeiro } from '@financeiro/entities'
import { EtapaFinanceiro, FormaDePagamento } from '@financeiro/enums'
import { z } from 'zod'

/** O id é o da negociação: o financeiro é um por negociação, e as telas partem dela. */
export const NegociacaoInput = z.object({ id: z.uuid() })

/** `aaaa-mm-dd`, como o `<input type="date">` manda; se o dia existe e já chegou é a entidade quem diz. */
export const DataDeNegocio = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

/** Reais com ponto e até duas casas (`"4500"`, `"4500.5"`); o limite e o zero são da entidade. */
export const Valor = z
	.string()
	.trim()
	.regex(/^\d+(\.\d{1,2})?$/)

export const FinanceiroOutput = z.object({
	id: z.string(),
	negociacaoId: z.string(),
	/** O processo que chegou a `CONFORME` e abriu o registro: a C02 mostra o painel só no dele (task 69). */
	processoId: z.string(),
	etapa: z.enum(EtapaFinanceiro),
	prefeituraPagouEm: z.string().nullable(),
	nota: z.object({ numero: z.string(), emitidaEm: z.string(), valor: z.string() }).nullable(),
	pagamento: z.object({ pagoEm: z.string(), valor: z.string(), forma: z.enum(FormaDePagamento) }).nullable(),
	abertoEm: z.date(),
	atualizadoEm: z.date(),
	encerradoEm: z.date().nullable(),
})

export function vistaDoFinanceiro(financeiro: Financeiro): z.infer<typeof FinanceiroOutput> {
	const p = financeiro.toProps()
	return {
		id: p.id,
		negociacaoId: p.negociacaoId,
		processoId: p.processoId,
		etapa: p.etapa,
		prefeituraPagouEm: p.prefeituraPagouEm,
		nota:
			p.notaNumero !== null && p.notaEmitidaEm !== null && p.notaValor !== null
				? { numero: p.notaNumero, emitidaEm: p.notaEmitidaEm, valor: p.notaValor }
				: null,
		pagamento:
			p.pagamentoEm !== null && p.pagamentoValor !== null && p.pagamentoForma !== null
				? { pagoEm: p.pagamentoEm, valor: p.pagamentoValor, forma: p.pagamentoForma }
				: null,
		abertoEm: p.criadoEm,
		atualizadoEm: p.atualizadoEm,
		encerradoEm: p.encerradoEm,
	}
}
