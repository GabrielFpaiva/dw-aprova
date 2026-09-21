// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ABAS_DE_NEGOCIACOES, LeiturasDoHub, SITUACOES_DA_NEGOCIACAO } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const NegociacaoNaListaSchema = z.object({
	id: z.string(),
	clienteId: z.string(),
	cliente: z.string(),
	unidade: z.string(),
	corretor: z.string(),
	valor: z.string(),
	atualizadoEm: z.date(),
	situacao: z.enum(SITUACOES_DA_NEGOCIACAO),
})

export const ListaDeNegociacoesInputSchema = z.object({ aba: z.enum(ABAS_DE_NEGOCIACOES).default('ATIVAS') })

export const ListaDeNegociacoesOutputSchema = z.object({
	contagem: z.object({
		ATIVAS: z.number(),
		AGUARDANDO_DECISAO: z.number(),
		CONCLUIDAS: z.number(),
		CANCELADAS: z.number(),
	}),
	negociacoes: z.array(NegociacaoNaListaSchema),
})

/** A05 · Negociações. */
@injectable()
export class ListaDeNegociacoes extends Handler<
	typeof ListaDeNegociacoesInputSchema,
	typeof ListaDeNegociacoesOutputSchema
> {
	readonly name = 'hub_lista_de_negociacoes'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListaDeNegociacoesInputSchema
	readonly outputSchema = ListaDeNegociacoesOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected handle(input: this['input']): Promise<this['output']> {
		return this.leituras.negociacoes(input.aba)
	}
}
