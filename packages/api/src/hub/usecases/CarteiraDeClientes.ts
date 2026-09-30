// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ABAS_DA_CARTEIRA, ETAPAS_COMERCIAIS, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { recorteDoCorrespondente } from './recorte'

const ABAS = Object.keys(ABAS_DA_CARTEIRA) as (keyof typeof ABAS_DA_CARTEIRA)[]

export const CarteiraDeClientesInputSchema = z.object({
	aba: z.enum(ABAS).optional(),
	/** O seletor "Todos os corretores" (task 20): recorta lista e contagem. */
	corretorId: z.uuid().optional(),
	/** Trecho do nome ou dígitos do CPF; recorta só a lista, como na B04. */
	busca: z.string().trim().max(100).optional(),
})

export const CarteiraDeClientesOutputSchema = z.object({
	contagem: z.object({
		TODOS: z.number(),
		EM_NEGOCIACAO: z.number(),
		FINANCIAMENTO: z.number(),
		CONTRATO_ASSINADO: z.number(),
		SEM_NEGOCIACAO: z.number(),
	}),
	/** As opções do seletor: os corretores dos clientes que quem lê enxerga, sem o recorte do filtro. */
	corretores: z.array(z.object({ id: z.string(), nome: z.string() })),
	clientes: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			cpf: z.string(),
			unidade: z.string().nullable(),
			corretor: z.string().nullable(),
			correspondente: z.string().nullable(),
			processoId: z.string().nullable(),
			atualizadoEm: z.date(),
			etapa: z.enum(ETAPAS_COMERCIAIS),
		}),
	),
})

/**
 * A03 · Clientes: a carteira de todos os corretores. Para o correspondente, recortada nos
 * clientes cuja negociação é dele — contagem inclusive.
 */
@injectable()
export class CarteiraDeClientes extends Handler<
	typeof CarteiraDeClientesInputSchema,
	typeof CarteiraDeClientesOutputSchema
> {
	readonly name = 'hub_carteira_de_clientes'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE, Papel.CORRESPONDENTE] as const
	readonly inputSchema = CarteiraDeClientesInputSchema
	readonly outputSchema = CarteiraDeClientesOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.leituras.carteira({
			aba: input.aba,
			correspondenteId: recorteDoCorrespondente(ctx),
			corretorId: input.corretorId,
			busca: input.busca,
		})
	}
}
