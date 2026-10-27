// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Mes } from '@meta/objects'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DesempenhoDosCorretoresInputSchema = z.object({
	/** `AAAA-MM`; sem ele, o mês corrente de Fortaleza. */
	mes: z.string().refine(Mes.ehValido, 'mês no formato AAAA-MM').optional(),
})

const dinheiro = z.string().regex(/^\d+\.\d{2}$/)

export const DesempenhoDosCorretoresOutputSchema = z.object({
	mes: z.string(),
	totais: z.object({
		meta: z.number(),
		vendas: z.number(),
		vgv: dinheiro,
		comissao: dinheiro,
		vendasSemComissao: z.number(),
	}),
	corretores: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			ativo: z.boolean(),
			recebeMeta: z.boolean(),
			meta: z.number().nullable(),
			vendas: z.number(),
			vgv: dinheiro,
			comissao: dinheiro,
			vendasSemComissao: z.number(),
		}),
	),
})

/**
 * `GET /hub/gerente/desempenho?mes=AAAA-MM` — o painel de metas e desempenho dos corretores (task 73,
 * decisão 12): por corretor, a meta do mês, as vendas, o VGV e a comissão. Só o Gerente: a comissão
 * é dele (task 70), e o corretor não lê o desempenho dos colegas.
 */
@injectable()
export class DesempenhoDosCorretores extends Handler<
	typeof DesempenhoDosCorretoresInputSchema,
	typeof DesempenhoDosCorretoresOutputSchema
> {
	readonly name = 'hub_desempenho_dos_corretores'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = DesempenhoDosCorretoresInputSchema
	readonly outputSchema = DesempenhoDosCorretoresOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input']): Promise<this['output']> {
		const mes = input.mes ?? Mes.doInstante(this.relogio.agora()).texto
		return this.leituras.desempenhoDosCorretores(mes)
	}
}
