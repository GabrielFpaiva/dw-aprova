import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeituraDoLeadAberto } from '@lead/repositories'
import { Mes } from '@meta/objects'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { indexar, ligar, montarTrafego, type OrigemGravada, sinalDeAnuncio } from '@trafego/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { TrafegoRepository } from '@trafego/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const LerLeadAbertoInputSchema = z.object({
	/** O lead, pelo caminho (`/leads/:id/aberto`). */
	id: z.uuid(),
})

const PessoaSchema = z.object({ id: z.string(), nome: z.string() })

export const LerLeadAbertoOutputSchema = z.object({
	id: z.string(),
	/** O do cliente, ou o que a pessoa deixou na captura. */
	nome: z.string().nullable(),
	estado: z.string(),
	responsavel: PessoaSchema.nullable(),
	/** De onde veio. */
	origem: z.object({
		canal: z.string().nullable(),
		anuncio: z.string().nullable(),
		campanha: z.string().nullable(),
		link: z.string().nullable(),
		/** O nome na Meta, quando o lead se liga a uma campanha (task 130.6). */
		nomeDaCampanha: z.string().nullable(),
		/** O da campanha no mês em que o lead chegou. Só para a gerente: ao corretor vem nulo. */
		custoPorLeadCentavos: z.number().nullable(),
		corretorDoLink: PessoaSchema.nullable(),
	}),
	/**
	 * O que a Duda apurou na conversa; nulo sem conversa. A carteira é só "assinada" ou não (`true`/`false`; nulo quando
	 * a pessoa não disse): a Duda não pergunta o tempo de carteira, e a folha não o inventa.
	 */
	apurado: z
		.object({
			rendaFamiliarCentavos: z.number().nullable(),
			carteiraAssinada: z.boolean().nullable(),
			fgts: z.boolean().nullable(),
			restricaoNoNome: z.boolean().nullable(),
			procura: z.string().nullable(),
		})
		.nullable(),
	/** Chegou, a Duda entregou, triagem, envio, aceite, visita: cada passo com a hora e quem fez, na ordem do tempo. */
	caminho: z.array(
		z.object({
			passo: z.enum(['CHEGOU', 'DUDA_ENTREGOU', 'TRIAGEM', 'ENVIO', 'ACEITE', 'VISITA']),
			em: z.date(),
			autor: z.string().nullable(),
			corretor: z.string().optional(),
			triagem: z.string().optional(),
			visitaEm: z.date().optional(),
		}),
	),
	/**
	 * A conversa com a Duda, só para ler, na ordem em que as mensagens foram gravadas. Ausente no lead sem conversa (o da
	 * página do anúncio, o do cadastro). A guarda de 12 meses pode ter levado parte das mensagens: vem o que sobrou.
	 */
	conversas: z
		.array(
			z.object({
				canal: z.string(),
				mensagens: z.array(
					z.object({ autor: z.enum(['PESSOA', 'BOT', 'EQUIPE']), texto: z.string(), em: z.date() }),
				),
			}),
		)
		.optional(),
})

/**
 * A folha do lead aberto, por cima da esteira (130.3): só a leitura da API. A tela espera a esteira da 130.1 e o
 * desenho no `design/dw-hub.pen`.
 *
 * **Privacidade.** Renda, FGTS, carteira e restrição são dado pessoal financeiro (spec do atendimento), e a conversa
 * também: só a gerente e o corretor responsável leem. O corretor que recebeu o envio e ainda não aceitou não é o
 * responsável, e outro corretor também não: os dois recebem a recusa da carteira alheia (404, como o resto do lead —
 * não se conta que o lead existe).
 *
 * **Auditoria.** Cada leitura entra na trilha (`ler_lead_aberto`), como a abertura do documento (`obter_documento`):
 * quem viu o dado financeiro e a conversa de quem, e quando. Só a leitura que alcançou o lead: a recusa não é leitura.
 */
@injectable()
export class LerLeadAberto extends Handler<
	typeof LerLeadAbertoInputSchema,
	typeof LerLeadAbertoOutputSchema
> {
	readonly name = 'ler_lead_aberto'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = LerLeadAbertoInputSchema
	readonly outputSchema = LerLeadAbertoOutputSchema

	constructor(
		private readonly leitura: LeituraDoLeadAberto,
		private readonly trafego: TrafegoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario!
		const alcance =
			usuario.papel === Papel.GERENTE
				? ({ tipo: 'TODOS' } as const)
				: ({ tipo: 'CARTEIRA', corretorId: usuario.id } as const)
		const lido = await this.leitura.ler(input.id, alcance, ctx.tx)
		if (!lido) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
		await this.withTransaction(ctx, async tx => {
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: lido.id,
				clienteId: lido.clienteId,
				dados: { comConversa: lido.conversas.length > 0 },
			})
		})
		const { conversas, clienteId: _clienteId, chegouEm, ...resto } = lido
		const origem = {
			...resto.origem,
			...(await this.campanha(resto.origem, chegouEm, usuario.papel === Papel.GERENTE)),
		}
		return { ...resto, origem, ...(conversas.length ? { conversas } : {}) }
	}

	private async campanha(origem: OrigemGravada, chegouEm: Date, comCusto: boolean) {
		const sinal = sinalDeAnuncio(origem)
		if (!sinal) return { nomeDaCampanha: null, custoPorLeadCentavos: null }
		const fatos = await this.trafego.fatos(Mes.doInstante(chegouEm))
		const indice = indexar(fatos.catalogo)
		const id = ligar(sinal, indice)
		return {
			nomeDaCampanha: (id && indice.campanhas.get(id)?.nome) || null,
			custoPorLeadCentavos: id && comCusto ? montarTrafego(fatos, [], id).total.custoPorLead : null,
		}
	}
}
