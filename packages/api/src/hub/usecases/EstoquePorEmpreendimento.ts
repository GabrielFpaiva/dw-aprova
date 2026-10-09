import { capaDaGaleria } from '@estoque/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub, SITUACOES_DO_EMPREENDIMENTO } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { DocumentoStorage, FotoStorage } from '@shared/storage'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EstoquePorEmpreendimentoInputSchema = z.object({
	/** O seletor "Todas as situações" da A09 (task 20): publicado ou pré-lançamento. */
	situacao: z.enum(SITUACOES_DO_EMPREENDIMENTO).optional(),
})

export const EstoquePorEmpreendimentoOutputSchema = z.object({
	indicadores: z.object({
		unidades: z.number(),
		disponiveis: z.number(),
		emNegociacao: z.number(),
		reservadas: z.number(),
		vendidasNoMes: z.number(),
		vendidasNoTotal: z.number(),
	}),
	empreendimentos: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			unidades: z.number(),
			disponiveis: z.number(),
			emNegociacao: z.number(),
			reservadas: z.number(),
			vendidas: z.number(),
			bloqueadas: z.number(),
			publicado: z.boolean(),
			/** O valor do prédio (task 93); null até o Gerente informar. */
			valor: z.string().nullable(),
			/** A primeira imagem da galeria que existe: pública, ou a antiga assinada por 1 h; `null` sem imagem. */
			capa: z.string().nullable(),
		}),
	),
	bloqueadas: z.array(
		z.object({ id: z.string(), unidade: z.string(), motivo: z.string().nullable(), desdeEm: z.date() }),
	),
})

/** A09 · Imóveis: o estoque por empreendimento. Também o perfil do estoque do Gerente. */
@injectable()
export class EstoquePorEmpreendimento extends Handler<
	typeof EstoquePorEmpreendimentoInputSchema,
	typeof EstoquePorEmpreendimentoOutputSchema
> {
	readonly name = 'hub_estoque_por_empreendimento'
	readonly auditoria = 'somente-leitura'
	/**
	 * O corretor lê o estoque (B10), mas só lê: quem bloqueia e libera unidade é o Gerente, e
	 * esses usecases recusam o papel dele na porta deles.
	 */
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = EstoquePorEmpreendimentoInputSchema
	readonly outputSchema = EstoquePorEmpreendimentoOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
		private readonly storage: DocumentoStorage,
		private readonly fotos: FotoStorage,
	) {
		super()
	}

	/**
	 * O corretor lê só o publicado: pré-lançamento não está à venda para ele (anexo B, item 24;
	 * decisões da supertask de 29/09, item 3). Os usecases que escolhem unidade recusam o mesmo
	 * (`UnidadeRepository.findAVenda`).
	 */
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lido = await this.leituras.estoque(
			this.relogio.agora(),
			ctx.usuario?.papel === Papel.CORRETOR,
			input.situacao,
		)
		const empreendimentos = await Promise.all(
			lido.empreendimentos.map(async ({ galeria, ...e }) => ({
				...e,
				capa: await capaDaGaleria(galeria, { documentos: this.storage, fotos: this.fotos }),
			})),
		)
		return { ...lido, empreendimentos }
	}
}
