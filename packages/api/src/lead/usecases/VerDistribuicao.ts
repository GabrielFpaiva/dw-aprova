import { SITUACOES_NA_DISTRIBUICAO, situacaoNaDistribuicao } from '@lead/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const VerDistribuicaoInputSchema = z.object({})

const SituacaoSchema = z.enum(SITUACOES_NA_DISTRIBUICAO)

export const VerDistribuicaoOutputSchema = z.object({
	/** A trava de lançamento: desligada, o Hub não mostra o selo nem a tabela (não há o que acompanhar). */
	ligada: z.boolean(),
	/** O relógio do servidor, para a tela contar a pausa sem confiar no do aparelho. */
	agora: z.date(),
	/** Os números em vigor. A gerente vê; quem muda é a equipe técnica (decisão de 21/12). */
	regras: z.object({
		prazoDoAceiteMinutos: z.number(),
		tentativas: z.number(),
		abreAs: z.number(),
		fechaAs: z.number(),
		cobrancaMinutos: z.number(),
		avisoAGerenteMinutos: z.number(),
		perdidosParaPausar: z.number(),
		semNinguemMinutos: z.number(),
	}),
	/** O selo da barra do corretor: a situação dele e até quando vai a pausa. Nulo para quem não recebe lead. */
	eu: z.object({ situacao: SituacaoSchema, pausadaAte: z.date().nullable() }).nullable(),
	/** Só para a gerente: os corretores ativos, com a situação, os leads de hoje e o tempo de aceite. */
	equipe: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			situacao: SituacaoSchema,
			pausadaAte: z.date().nullable(),
			leadsHoje: z.number(),
			tempoDeAceiteSegundos: z.number().nullable(),
			aguardandoAceite: z.boolean(),
		}),
	),
})

/**
 * A distribuição automática dos leads como o Hub mostra (refeita em 21/12): o corretor vê a própria situação no selo da
 * barra; a gerente vê a equipe inteira e as regras, sem editar.
 */
@injectable()
export class VerDistribuicao extends Handler<
	typeof VerDistribuicaoInputSchema,
	typeof VerDistribuicaoOutputSchema
> {
	readonly name = 'ver_distribuicao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = VerDistribuicaoInputSchema
	readonly outputSchema = VerDistribuicaoOutputSchema

	constructor(private readonly distribuicao: DistribuicaoRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		const { ligada, ligadaEm: _ligadaEm, ...regras } = await this.distribuicao.regras(ctx.tx)
		const usuario = ctx.usuario!
		const situacao = (p: {
			pausadaAte: Date | null
			pausadaPor: Parameters<typeof situacaoNaDistribuicao>[0]['por']
		}) => situacaoNaDistribuicao({ ate: p.pausadaAte, por: p.pausadaPor }, agora, regras)
		const vigente = (ate: Date | null) => (ate && ate.getTime() > agora.getTime() ? ate : null)

		const minha = usuario.papel === Papel.CORRETOR ? await this.distribuicao.pessoa(usuario.id, ctx.tx) : null
		const equipe = usuario.papel === Papel.GERENTE ? await this.distribuicao.equipe(agora, ctx.tx) : []
		return {
			ligada,
			agora,
			regras,
			eu: minha ? { situacao: situacao(minha), pausadaAte: vigente(minha.pausadaAte) } : null,
			equipe: equipe.map(p => ({
				id: p.id,
				nome: p.nome,
				situacao: situacao(p),
				pausadaAte: vigente(p.pausadaAte),
				leadsHoje: p.leadsHoje,
				tempoDeAceiteSegundos: p.tempoDeAceiteSegundos,
				aguardandoAceite: p.aguardandoAceite,
			})),
		}
	}
}
