// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub, type RecorteDaBusca } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { etapaNegociacao, etapaProcesso } from '@shared/db/drizzle/schema'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** O popover da navbar mostra poucos por grupo; quem quer mais refina o termo. */
export const RESULTADOS_POR_GRUPO = 5

export const BuscaGlobalInputSchema = z.object({
	/** Trecho do nome ou dígitos do CPF. A navbar só busca a partir de dois caracteres. */
	q: z.string().trim().min(2).max(100),
})

const grupo = <T extends z.ZodTypeAny>(item: T) => z.object({ itens: z.array(item), temMais: z.boolean() })

export const BuscaGlobalOutputSchema = z.object({
	clientes: grupo(
		z.object({
			id: z.string(),
			nome: z.string(),
			cpf: z.string(),
			unidade: z.string().nullable(),
			corretor: z.string().nullable(),
		}),
	),
	negociacoes: grupo(
		z.object({
			id: z.string(),
			clienteId: z.string(),
			cliente: z.string(),
			cpf: z.string(),
			unidade: z.string(),
			etapa: z.enum(etapaNegociacao.enumValues),
			corretor: z.string(),
		}),
	),
	processos: grupo(
		z.object({
			id: z.string(),
			negociacaoId: z.string(),
			cliente: z.string(),
			cpf: z.string(),
			unidade: z.string(),
			etapa: z.enum(etapaProcesso.enumValues),
		}),
	),
})

function recorteDe(ctx: ExecutionContext): RecorteDaBusca {
	const quem = ctx.usuario!
	if (quem.papel === Papel.CORRETOR) return { papel: 'CORRETOR', id: quem.id }
	if (quem.papel === Papel.CORRESPONDENTE) return { papel: 'CORRESPONDENTE', id: quem.id }
	return { papel: 'GERENTE' }
}

/**
 * G01 · Busca global da navbar, para os três papéis do Hub. Cada um acha só o que as telas dele
 * abrem, e no recorte delas (ver `DrizzleBuscaGlobal`): o resultado leva a uma tela que responde.
 */
@injectable()
export class BuscaGlobal extends Handler<typeof BuscaGlobalInputSchema, typeof BuscaGlobalOutputSchema> {
	readonly name = 'hub_busca_global'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = BuscaGlobalInputSchema
	readonly outputSchema = BuscaGlobalOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.leituras.buscaGlobal(input.q, recorteDe(ctx), RESULTADOS_POR_GRUPO)
	}
}
