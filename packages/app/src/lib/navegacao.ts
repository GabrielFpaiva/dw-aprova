import type { AnyRouter } from '@tanstack/react-router'
import type { Contexto } from '../contexto'
import type { AcaoDoErro } from '../telas/acaoDoErro'

/**
 * Quantos passos atrás, no histórico do aparelho, estão o explorar e o detalhe que abriram esta tela. Vai no `state`
 * da entrada (o navegador o guarda por entrada, também depois de recarregar): sem ele, a tela foi aberta por link
 * direto e não há o que desfazer.
 */
export type Atras = { explorar?: number; detalhe?: number; compra?: number; origem?: number }

declare module '@tanstack/react-router' {
	interface HistoryState {
		atras?: Atras
		transicao?: 'voltar'
	}
}

type Router = Pick<AnyRouter, 'navigate' | 'history' | 'state'>

const atrasDaqui = (router: Router): Atras => router.state.location.state.atras ?? {}

/** Trocar de aba troca a entrada (`replace`): o Voltar do aparelho não passeia entre as abas (lição da #284). */
export const irParaAba = (router: Router, caminho: string) => router.navigate({ to: caminho, replace: true })

/**
 * A 05 terminou: a guarda toma o lugar dela, e o Voltar não a remonta (o crédito iria de novo). A guarda, e não o
 * explorar direto, porque o próximo passo é da API (frente 3, decisão 5): com a identidade desligada, o explorar com a
 * faixa; ligada, a 04A (frente 4).
 */
export const sairDaAnalise = (router: Router) => router.navigate({ to: '/', replace: true })

/**
 * A faixa "Confirme sua identidade" do explorar abre a 04A com o explorar atrás: a seta das telas 04 desfaz até ele
 * (`voltarAoExplorar`), sem empilhar outro explorar.
 */
export const abrirIdentidade = (router: Router) =>
	router.navigate({ to: '/identidade', state: { atras: { explorar: 1 } } })

/**
 * A faixa "Continue sua pré-aprovação" abre o passo de agora com o explorar atrás: a seta da 05A desfaz até ele
 * (`voltarAoExplorar`), sem empilhar outro explorar.
 */
export const abrirPreAprovacao = (router: Router, caminho: string) =>
	router.navigate({ to: caminho, state: { atras: { explorar: 1 } } })

/** O "Ver detalhes" da faixa recusada abre a 05J com o explorar atrás: o "Ver os imóveis" dela desfaz até ele. */
export const abrirRecusa = (router: Router) =>
	router.navigate({ to: '/pre-aprovacao/recusada', state: { atras: { explorar: 1 } } })

export const abrirImovel = (router: Router, id: string) =>
	router.navigate({ to: '/imoveis/$id', params: { id }, state: { atras: { explorar: 1 } } })

export function abrirInteresse(router: Router, id: string) {
	const { explorar } = atrasDaqui(router)
	return router.navigate({
		to: '/imoveis/$id/interesse',
		params: { id },
		state: { atras: { detalhe: 1, explorar: explorar === undefined ? undefined : explorar + 1 } },
	})
}

/**
 * Voltar é desfazer (review do Codex na #284): com o explorar atrás, volta até ele no histórico; aberto por link
 * direto, troca a entrada pelo explorar. Nunca empilha `explorar → detalhe → explorar`, em que o Voltar seguinte
 * reabriria o imóvel (ou o diálogo já enviado, que daria 409).
 */
export function voltarAoExplorar(router: Router) {
	const { explorar } = atrasDaqui(router)
	if (explorar) return router.history.go(-explorar)
	return router.navigate({ to: '/explorar', replace: true, state: { transicao: 'voltar' } })
}

/** O "Agora não" do 17: o detalhe que o abriu, ou o detalhe no lugar do diálogo aberto por link direto. */
export function voltarAoImovel(router: Router, id: string) {
	const { detalhe } = atrasDaqui(router)
	if (detalhe) return router.history.go(-detalhe)
	return router.navigate({
		to: '/imoveis/$id',
		params: { id },
		replace: true,
		state: { transicao: 'voltar' },
	})
}

/** O "Documentos" da 20 abre a 20.1 com a Minha compra um passo atrás. */
export const abrirDocumentos = (router: Router, veioDaMinhaCompra = true) =>
	router.navigate({
		to: '/minha-compra/documentos',
		...(veioDaMinhaCompra ? { state: { atras: { compra: 1 } } } : {}),
	})

/**
 * A seta da 20.1 é desfazer, como a do detalhe: com a Minha compra atrás, volta a ela; aberta por link direto (o toque
 * na notificação, a 31-F), troca a entrada pela Minha compra. O 404 na lista (só da API de antes, com a negociação
 * cancelada; a nova responde 200 com a consulta) também volta por aqui (I4).
 */
export function voltarAMinhaCompra(router: Router) {
	const { compra } = atrasDaqui(router)
	if (compra) return router.history.go(-compra)
	return router.navigate({ to: '/minha-compra', replace: true, state: { transicao: 'voltar' } })
}

/** A Duda abre por cima do Perfil ou do Explorar, e a seta desfaz; aberta por link direto, dá lugar ao Explorar. */
export const abrirDuda = (router: Router) => router.navigate({ to: '/duda', state: { atras: { origem: 1 } } })

export function voltarDaDuda(router: Router) {
	const { origem } = atrasDaqui(router)
	if (origem) return router.history.go(-origem)
	return router.navigate({ to: '/explorar', replace: true, state: { transicao: 'voltar' } })
}

/**
 * A ação da tela de erro de qualquer rota (`ErroDaRota`). "Ver outros imóveis" é o mesmo Voltar do detalhe (menor do
 * revisor na #284: empilhava o explorar por cima do imóvel que falhou); "Entrar de novo" troca a tela pela abertura,
 * com a sessão e o cache de quem saiu fora.
 */
export async function agirNoErro(
	router: Router & Pick<AnyRouter, 'invalidate' | 'options'>,
	acao: AcaoDoErro,
) {
	if (acao.tipo === 'tentar') return router.invalidate()
	if (acao.tipo === 'explorar') return voltarAoExplorar(router)
	const { sessao, queryClient } = router.options.context as Contexto
	await sessao.sair()
	queryClient.clear()
	return router.navigate({ to: '/abertura', replace: true })
}
