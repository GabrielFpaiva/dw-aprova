// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import {
	CARTOES_DE_INICIO,
	COLUNAS_DA_ESTEIRA,
	type ColunaDaEsteira,
	MOTIVOS_DA_DUDA,
	MOTIVOS_DO_CARTAO,
	montarEsteira,
	painelDaDuda,
	Relogio,
	TETO_DE_CARTOES,
} from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { FILTROS_DE_ORIGEM, LeiturasDoHub } from '@hub/repositories'
import { Mes } from '@meta/objects'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { type FatosDoTrafego, indexar, montarTrafego, nomeDaCampanha } from '@trafego/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { TrafegoRepository } from '@trafego/repositories'
import { injectable } from 'tsyringe-neo'
import { ZodError, z } from 'zod'
import { EnvioNaFilaSchema } from './LeadsDoGerente'

/** Quantos cartões trazer de uma coluna; vem da URL como texto. */
const quantos = z.coerce.number().int().min(CARTOES_DE_INICIO).max(TETO_DE_CARTOES).default(CARTOES_DE_INICIO)

export const EsteiraDoGerenteInputSchema = z.object({
	/** `AAAA-MM`; sem ele, o mês corrente de Fortaleza. */
	mes: z.string().refine(Mes.ehValido, 'mês no formato AAAA-MM').optional(),
	corretor: z.uuid().optional(),
	/** O canal; o que esta API não conhece é ignorado, como os filtros da A02. */
	canal: z.enum(FILTROS_DE_ORIGEM).optional().catch(undefined),
	duda: quantos,
	triagem: quantos,
	/** Os cartões da coluna Corretor; `corretor` é o filtro. */
	corretores: quantos,
	visita: quantos,
	credito: quantos,
	contrato: quantos,
})

const pessoaDaEquipe = z.object({ id: z.string(), nome: z.string() })

const cartao = z.object({
	id: z.string(),
	nome: z.string(),
	motivo: z.enum([...MOTIVOS_DO_CARTAO, ...MOTIVOS_DA_DUDA, 'ASSINOU']),
	desde: z.date(),
	parado: z.boolean(),
	quando: z.date().nullable(),
	quantidade: z.number().nullable(),
	etapa: z.string().nullable(),
	corretor: pessoaDaEquipe.nullable(),
	origem: z.object({
		canal: z.string().nullable(),
		campanha: z.string().nullable(),
		anuncio: z.string().nullable(),
		/** O nome na Meta, quando a pessoa se liga a uma campanha. */
		nomeDaCampanha: z.string().nullable(),
	}),
	podeEnviar: z.boolean(),
})

const destinatario = z.object({ id: z.string(), nome: z.string(), email: z.string() })

const coluna = z.object({
	agora: z.number(),
	noMes: z.number(),
	parados: z.number(),
	cartoes: z.array(cartao),
})

const doAnuncio = {
	/** Centavos. */
	investido: z.number(),
	leads: z.number(),
	custoPorLead: z.number().nullable(),
}

export const EsteiraDoGerenteOutputSchema = z.object({
	/** O instante da leitura: a tela conta os prazos por ele, e não pelo relógio do aparelho. */
	agora: z.date(),
	mes: z.string(),
	contratosNoMes: z.number(),
	meta: z.number().nullable(),
	parados: z.number(),
	/** A mediana da primeira resposta no mês, em segundos: a da aba Duda. Os filtros não mexem nela. */
	dudaRespondeEm: z.number().nullable(),
	corretores: z.array(pessoaDaEquipe),
	/** A quem o "Enviar ao corretor" envia, e a própria gerente: os mesmos da A02. */
	paraEnviar: z.array(destinatario),
	voce: destinatario.nullable(),
	/** Todo lead que está com a distribuição automática, com qualquer filtro, mês ou corte: ela também o envia. */
	comADistribuicao: z.array(
		z.object({
			id: z.string(),
			nome: z.string(),
			responsavel: pessoaDaEquipe.nullable(),
			envio: EnvioNaFilaSchema,
		}),
	),
	/**
	 * As campanhas no ar e os números de anúncio do mês (task 130.6). Nulo antes da primeira leitura da Meta e com
	 * filtro de corretor ou de origem: o gasto não se divide por eles.
	 */
	trafego: z
		.object({
			...doAnuncio,
			campanhas: z.array(
				z.object({ id: z.string(), nome: z.string(), imagem: z.string().nullable(), ...doAnuncio }),
			),
		})
		.nullable(),
	colunas: z.object(
		Object.fromEntries(COLUNAS_DA_ESTEIRA.map(c => [c, coluna])) as Record<ColunaDaEsteira, typeof coluna>,
	),
})

/** `GET /hub/gerente/esteira` (task 130.1): em que etapa cada pessoa está e quem passou do prazo. Só a Gerente. */
@injectable()
export class EsteiraDoGerente extends Handler<
	typeof EsteiraDoGerenteInputSchema,
	typeof EsteiraDoGerenteOutputSchema
> {
	readonly name = 'hub_esteira_do_gerente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = EsteiraDoGerenteInputSchema
	readonly outputSchema = EsteiraDoGerenteOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly trafego: TrafegoRepository,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = this.relogio.agora()
		const corrente = Mes.doInstante(agora)
		const mes = input.mes ?? corrente.texto
		// o schema não vê o relógio
		if (corrente.antesDe(Mes.de(mes)))
			throw new ZodError([{ code: 'custom', path: ['mes'], message: 'mês no futuro', input: mes }])

		const filtro = { corretor: input.corretor, canal: input.canal }
		const [lida, fatos] = await Promise.all([
			this.leituras.esteira(agora, mes, filtro, ctx.usuario!.id),
			this.trafego.fatos(Mes.de(mes)),
		])
		const indice = indexar(fatos.catalogo)
		const { colunas, parados, comADistribuicao } = montarEsteira({
			pessoas: lida.pessoas,
			contratos: lida.contratos,
			duda: lida.duda,
			prazos: lida.prazos,
			filtro,
			quantos: {
				DUDA: input.duda,
				TRIAGEM: input.triagem,
				CORRETOR: input.corretores,
				VISITA: input.visita,
				CREDITO: input.credito,
				CONTRATO: input.contrato,
			},
			agora,
		})

		const duda = painelDaDuda(lida.duda, Mes.de(mes), agora)
		// a conversa é sempre do Instagram e não tem corretor
		const dudaNoFiltro = !filtro.corretor && (!filtro.canal || filtro.canal === 'INSTAGRAM')
		const noMes = { ...lida.noMes, DUDA: dudaNoFiltro ? duda.conversas : 0 }

		return {
			agora,
			mes,
			contratosNoMes: colunas.CONTRATO.agora,
			meta: lida.meta,
			parados,
			dudaRespondeEm: duda.primeiraRespostaSegundos,
			corretores: lida.corretores,
			paraEnviar: lida.paraEnviar,
			voce: lida.voce,
			comADistribuicao,
			trafego: filtro.corretor || filtro.canal ? null : doTrafego(fatos),
			colunas: Object.fromEntries(
				COLUNAS_DA_ESTEIRA.map(c => {
					const { cartoes, ...numeros } = colunas[c]
					return [
						c,
						{
							...numeros,
							noMes: noMes[c],
							cartoes: cartoes.map(({ origem, ...cartao }) => ({
								...cartao,
								origem: {
									canal: origem.canal,
									campanha: origem.campanha,
									anuncio: origem.anuncio,
									nomeDaCampanha: nomeDaCampanha(origem, indice),
								},
							})),
						},
					]
				}),
			) as this['output']['colunas'],
		}
	}
}

function doTrafego(fatos: FatosDoTrafego): EsteiraDoGerente['output']['trafego'] {
	const { total, campanhas } = montarTrafego(fatos, [])
	if (total.investido === null) return null
	return {
		investido: total.investido,
		leads: total.leads,
		custoPorLead: total.custoPorLead,
		campanhas: campanhas
			.filter(c => c.noAr)
			.map(({ id, nome, imagem, investido, leads, custoPorLead }) => ({
				id,
				nome,
				imagem,
				investido: investido ?? 0,
				leads,
				custoPorLead,
			})),
	}
}
