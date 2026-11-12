// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import {
	ABAS_DA_CARTEIRA_DO_CORRETOR,
	CREDITOS_NA_CARTEIRA,
	ETAPAS_DO_CLIENTE,
	LeiturasDoHub,
} from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { PaginaInput, PaginaOutput } from './pagina'

const ABAS = Object.keys(ABAS_DA_CARTEIRA_DO_CORRETOR) as [
	keyof typeof ABAS_DA_CARTEIRA_DO_CORRETOR,
	...(keyof typeof ABAS_DA_CARTEIRA_DO_CORRETOR)[],
]

export const CarteiraDoCorretorInputSchema = z.object({
	aba: z.enum(ABAS).optional(),
	/** Trecho do nome ou dígitos do CPF. */
	busca: z.string().trim().max(100).optional(),
	/** O seletor "Todas as etapas": uma etapa só, somada à aba e à busca. */
	etapa: z.enum(ETAPAS_DO_CLIENTE).optional(),
	pagina: PaginaInput,
})

export const CarteiraDoCorretorOutputSchema = z.object({
	contagem: z.object({
		TODOS: z.number(),
		...Object.fromEntries(ABAS.map(a => [a, z.number()])),
	} as Record<'TODOS' | (typeof ABAS)[number], z.ZodNumber>),
	clientes: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			cpf: z.string(),
			unidade: z.string().nullable(),
			correspondente: z.string().nullable(),
			atualizadoEm: z.date(),
			etapa: z.enum(ETAPAS_DO_CLIENTE),
			/** Completo — é a carteira dele — para o WhatsApp. */
			telefone: z.string().nullable(),
			/** A negociação que decide a etapa (B08); null sem ela ou se é de outro corretor. */
			negociacaoId: z.string().nullable(),
			/** Task 72: "esperando a análise de crédito" ou "crédito não aprovado", só no financiamento. */
			credito: z.enum(CREDITOS_NA_CARTEIRA).nullable(),
		}),
	),
	/** Task 121: 10 por página (eram 50, task 42); o total é o do recorte dela (aba, etapa e busca). */
	pagina: PaginaOutput,
})

/**
 * B04 · Corretor — meus clientes: a carteira dele, com a etapa comercial mais recente de cada um.
 * O corretor não escolhe corretor: o filtro da A03 não existe aqui, e o recorte é ele mesmo.
 */
@injectable()
export class CarteiraDoCorretor extends Handler<
	typeof CarteiraDoCorretorInputSchema,
	typeof CarteiraDoCorretorOutputSchema
> {
	readonly name = 'hub_carteira_do_corretor'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = CarteiraDoCorretorInputSchema
	readonly outputSchema = CarteiraDoCorretorOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.leituras.carteiraDoCorretor(
			ctx.usuario!.id,
			input.aba,
			input.busca,
			input.etapa,
			input.pagina,
		)
	}
}
