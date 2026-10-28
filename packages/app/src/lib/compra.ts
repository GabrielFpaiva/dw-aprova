import { ErroDaApi } from '../api/erros'
import type { Api } from '../api/rotasDaApi'
import type { ItemDosMeusDocumentos, MeuFinanciamento, MeuInteresse, MinhaNegociacao } from '../api/tipos'
import { acaoDoErro } from '../telas/acaoDoErro'

export type EtapaDaLinha = { titulo: string; detalhe: string | null; estado: 'feito' | 'atual' | 'futuro' }

export type MinhaCompra =
	| { tipo: 'vazia' }
	| { tipo: 'interesse'; interesse: MeuInteresse; foto: string | null }
	| {
			tipo: 'negociacao'
			negociacao: MinhaNegociacao
			empreendimento: { nome: string; bairro: string; foto: string | null } | null
			financiamento: MeuFinanciamento | null
			documentos: ItemDosMeusDocumentos[]
	  }

const FUSO = 'America/Fortaleza'
export const diaEMes = (iso: string): string =>
	new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: FUSO }).format(new Date(iso))

/** A leitura que dá 404 com aquele código vira nulo; outro erro sobe para a tela de erro da rota. */
export async function ouNulo<T>(pedido: Promise<T>, codigo: string): Promise<T | null> {
	try {
		return await pedido
	} catch (erro) {
		if (erro instanceof ErroDaApi && erro.codigo === codigo) return null
		throw erro
	}
}

/**
 * O prédio na Minha compra é enfeite (o nome, o bairro e a capa): fora do catálogo ou com a leitura falhando, a tela
 * segue com "Seu imóvel" e o bloco no lugar da foto, como a vitrine no detalhe (revisar-pr §3, "Leitura opcional").
 */
const enfeite = <T>(pedido: Promise<T>): Promise<T | null> =>
	pedido.catch(erro => {
		// a sessão que caiu sobe: o `queryCache` leva à abertura (review da #302)
		if (erro instanceof ErroDaApi && erro.codigo === 'SESSAO_INVALIDA') throw erro
		return null
	})

/**
 * O erro da leitura da Minha compra na tela de erro: o código que, no explorar, manda a outros imóveis
 * (`UNIDADE_INDISPONIVEL`, que o `/negociacao` também lança) aqui é "Tentar de novo" (review da #302). A aba é a da
 * compra do cliente, e "Ver outros imóveis" o tiraria dela.
 */
export function erroDaMinhaCompra(erro: unknown): unknown {
	if (erro instanceof ErroDaApi && acaoDoErro(erro).tipo === 'explorar')
		return new ErroDaApi(erro.status, 'LEITURA_DA_COMPRA')
	return erro
}

type ApiDaCompra = Pick<
	Api,
	'obterNegociacao' | 'obterInteresse' | 'obterFinanciamento' | 'listarMeusDocumentos' | 'obterEmpreendimento'
>

/**
 * O que a aba Minha compra mostra (spec da 31, "Rotas"): com negociação, a 20; sem, o interesse aberto (19.1) ou a
 * vazia (19). A negociação cancelada não chega (o `/negociacao` só devolve a ativa); se chegar, é como não ter. A lista
 * que volta como consulta (cancelada entre as leituras) não entra nos documentos da negociação.
 *
 * Com negociação, o `/interesse` não é lido (I9 da revisão): o interesse que a abriu virou `CONVERTIDO`, e o que
 * viesse seria 404 ou o interesse aberto de outro prédio, com a data errada na linha do tempo.
 */
export async function lerMinhaCompra(api: ApiDaCompra): Promise<MinhaCompra> {
	const negociacao = await ouNulo(api.obterNegociacao(), 'NEGOCIACAO_NAO_ENCONTRADA')
	if (!negociacao || negociacao.etapa === 'CANCELADA') {
		const interesse = await ouNulo(api.obterInteresse(), 'INTERESSE_NAO_ENCONTRADO')
		if (!interesse) return { tipo: 'vazia' }
		const predio = await enfeite(api.obterEmpreendimento(interesse.empreendimentoId))
		return { tipo: 'interesse', interesse, foto: capa(predio) }
	}
	const [financiamento, documentos, predio] = await Promise.all([
		ouNulo(api.obterFinanciamento(), 'PROCESSO_NAO_ENCONTRADO'),
		// o 404 só vem da API de antes (negociação cancelada); a nova responde 200 com `consulta: true`
		ouNulo(api.listarMeusDocumentos(), 'NEGOCIACAO_NAO_ENCONTRADA'),
		negociacao.empreendimentoId
			? enfeite(api.obterEmpreendimento(negociacao.empreendimentoId))
			: Promise.resolve(null),
	])
	return {
		tipo: 'negociacao',
		negociacao,
		financiamento,
		// a lista de consulta (a negociação cancelou entre as duas leituras) é a da pré-aprovação, não a da negociação
		documentos: documentos && documentos.consulta !== true ? documentos.itens : [],
		empreendimento: predio
			? {
					nome: predio.empreendimento.nome,
					bairro: predio.empreendimento.endereco.bairro,
					foto: capa(predio),
				}
			: null,
	}
}

/** A capa do prédio (a primeira da galeria) na 19.1 e na 20; sem foto, a `Foto` põe o bloco no lugar. */
const capa = (predio: { empreendimento: { galeria: string[] } } | null): string | null =>
	predio?.empreendimento.galeria[0] ?? null

const DEPOIS_DO_CONTRATO: ReadonlySet<MinhaNegociacao['etapa']> = new Set([
	'CONTRATO_ASSINADO',
	'IMOVEL_ENTREGUE',
])

/** "Análise do financiamento": a situação que o app não conhece cai em "Em análise" (Review Focus 4). */
function analise(f: MeuFinanciamento | null): EtapaDaLinha {
	const titulo = 'Análise do financiamento'
	if (!f) return { titulo, detalhe: 'Ainda não começou', estado: 'futuro' }
	if (f.situacao === 'CONFORME') return { titulo, detalhe: 'Análise concluída', estado: 'feito' }
	return { titulo, detalhe: 'Em análise', estado: 'atual' }
}

function assinatura(f: MeuFinanciamento | null, etapa: MinhaNegociacao['etapa']): EtapaDaLinha {
	const titulo = 'Assinatura'
	if (DEPOIS_DO_CONTRATO.has(etapa)) return { titulo, detalhe: null, estado: 'feito' }
	if (f?.situacao === 'AGUARDANDO_ASSINATURA')
		return { titulo, detalhe: 'O formulário está com você para assinar', estado: 'atual' }
	if (f?.situacao === 'CONFORME')
		return { titulo, detalhe: 'Análise concluída, falta assinar', estado: 'atual' }
	return { titulo, detalhe: null, estado: 'futuro' }
}

/** O que o cliente ainda deve mandar, ou que o corretor anexa por ele: o que falta e o devolvido. */
export const faltaDocumento = (d: ItemDosMeusDocumentos): boolean =>
	d.situacao === 'FALTA' || d.situacao === 'DEVOLVIDO'

/**
 * A linha do tempo da 20 (spec da 31, tabela "Linha do tempo"). A API decide o que o cliente vê (`SituacaoNoApp`); o
 * app escolhe a palavra, e nenhuma palavra é "aprovado" (decisão 3). O "Interesse enviado" vai sem data (I9).
 */
export function linhaDoTempo(c: {
	negociacao: MinhaNegociacao
	financiamento: MeuFinanciamento | null
	documentos: ItemDosMeusDocumentos[]
}): EtapaDaLinha[] {
	const { etapa } = c.negociacao
	const faltam = c.documentos.filter(faltaDocumento).length
	return [
		{ titulo: 'Interesse enviado', detalhe: null, estado: 'feito' },
		faltam > 0
			? { titulo: 'Documentos', detalhe: faltam === 1 ? 'Falta 1' : `Faltam ${faltam}`, estado: 'atual' }
			: { titulo: 'Documentos', detalhe: 'Em dia', estado: 'feito' },
		analise(c.financiamento),
		assinatura(c.financiamento, etapa),
		{
			titulo: 'Contrato assinado',
			detalhe: null,
			estado: DEPOIS_DO_CONTRATO.has(etapa) ? 'feito' : 'futuro',
		},
		{
			titulo: 'Imóvel entregue',
			detalhe: etapa === 'CONTRATO_ASSINADO' ? 'Aguardando a entrega' : null,
			estado: etapa === 'IMOVEL_ENTREGUE' ? 'feito' : etapa === 'CONTRATO_ASSINADO' ? 'atual' : 'futuro',
		},
	]
}
