// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EsteiraRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const VerEsteiraInputSchema = z.object({})

const PessoaSchema = z.object({
	id: z.string(),
	nome: z.string(),
	papel: z.string(),
	recebeLeads: z.boolean(),
})

export const VerEsteiraOutputSchema = z.object({
	ligada: z.boolean(),
	ligadaEm: z.date().nullable(),
	/** Os números em vigor (proposta inicial de 08/12/2026, a confirmar com a Jhulyenne antes de ligar). */
	regras: z.object({
		prazoDoAceiteMinutos: z.number(),
		tentativas: z.number(),
		abreAs: z.number(),
		fechaAs: z.number(),
		cobrancaMinutos: z.number(),
		avisoAGerenteMinutos: z.number(),
	}),
	/** A chave de quem pergunta: o corretor liga e desliga a própria. Nula para quem não pode estar no rodízio. */
	eu: PessoaSchema.nullable(),
	/** Só para a gerente: todos os que podem estar no rodízio, com a chave de cada um. Vazio para o corretor. */
	equipe: z.array(PessoaSchema),
})

/**
 * A esteira automática dos leads (08/12/2026) como o Hub mostra: ligada ou não, os números e quem está no rodízio. O
 * corretor vê a própria chave; a gerente, a de todos (ela muda a de qualquer um, e a dela também).
 */
@injectable()
export class VerEsteira extends Handler<typeof VerEsteiraInputSchema, typeof VerEsteiraOutputSchema> {
	readonly name = 'ver_esteira'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = VerEsteiraInputSchema
	readonly outputSchema = VerEsteiraOutputSchema

	constructor(private readonly esteira: EsteiraRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const { ligada, ligadaEm, ...regras } = await this.esteira.regras(ctx.tx)
		const pessoas = await this.esteira.pessoasDoRodizio(ctx.tx)
		const eu = pessoas.find(p => p.id === ctx.usuario!.id) ?? null
		const equipe = ctx.usuario!.papel === Papel.GERENTE ? pessoas : []
		return { ligada, ligadaEm, regras, eu, equipe }
	}
}
