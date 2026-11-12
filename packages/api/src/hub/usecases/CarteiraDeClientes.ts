// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ABAS_DA_CARTEIRA, CREDITOS_NA_CARTEIRA, ETAPAS_COMERCIAIS, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { PaginaInput, PaginaOutput } from './pagina'
import { recorteDoCorrespondente } from './recorte'

const ABAS = Object.keys(ABAS_DA_CARTEIRA) as (keyof typeof ABAS_DA_CARTEIRA)[]

export const CarteiraDeClientesInputSchema = z.object({
	aba: z.enum(ABAS).optional(),
	/** O seletor "Todos os corretores" (task 20): recorta lista e contagem. */
	corretorId: z.uuid().optional(),
	/** Trecho do nome ou dígitos do CPF; recorta só a lista, como na B04. */
	busca: z.string().trim().max(100).optional(),
	/**
	 * Task 72: a etiqueta do crédito; recorta lista e contagem. Um valor que esta API não conhece (o de um
	 * site mais novo) é ignorado, e não um 400 que derruba a A03.
	 */
	credito: z.enum(CREDITOS_NA_CARTEIRA).optional().catch(undefined),
	pagina: PaginaInput,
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
			/** Task 72: "esperando a análise de crédito" ou "crédito não aprovado", só no financiamento. */
			credito: z.enum(CREDITOS_NA_CARTEIRA).nullable(),
			/** Com DDD, só dígitos, para o WhatsApp (task 92); nulo sem telefone. */
			whatsapp: z.string().nullable(),
		}),
	),
	/**
	 * O recorte do crédito que esta leitura aplicou (task 72; o desconhecido vem nulo). Sem o campo (a API de
	 * antes), o site não oferece o filtro, que ela ignoraria calada.
	 */
	recorte: z.object({ credito: z.enum(CREDITOS_NA_CARTEIRA).nullable() }),
	/** Task 121: 10 por página (eram 50, task 42); o total é o do recorte dela (aba, corretor, crédito e busca). */
	pagina: PaginaOutput,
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

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lida = await this.leituras.carteira({
			aba: input.aba,
			correspondenteId: recorteDoCorrespondente(ctx),
			corretorId: input.corretorId,
			busca: input.busca,
			credito: input.credito,
			pagina: input.pagina,
		})
		return { ...lida, recorte: { credito: input.credito ?? null } }
	}
}
