import type { AnyRouter } from '@tanstack/react-router'

/**
 * Quantos passos atrás, no histórico do aparelho, estão o explorar e o detalhe que abriram esta tela. Vai no `state`
 * da entrada (o navegador o guarda por entrada, também depois de recarregar): sem ele, a tela foi aberta por link
 * direto e não há o que desfazer.
 */
export type Atras = { explorar?: number; detalhe?: number }

declare module '@tanstack/react-router' {
	interface HistoryState {
		atras?: Atras
	}
}

type Router = Pick<AnyRouter, 'navigate' | 'history' | 'state'>

const atrasDaqui = (router: Router): Atras => router.state.location.state.atras ?? {}

/** A 05 terminou: o explorar toma o lugar dela, e o Voltar não a remonta (o crédito iria de novo). */
export const sairDaAnalise = (router: Router) => router.navigate({ to: '/explorar', replace: true })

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
	return router.navigate({ to: '/explorar', replace: true })
}

/** O "Agora não" do 17: o detalhe que o abriu, ou o detalhe no lugar do diálogo aberto por link direto. */
export function voltarAoImovel(router: Router, id: string) {
	const { detalhe } = atrasDaqui(router)
	if (detalhe) return router.history.go(-detalhe)
	return router.navigate({ to: '/imoveis/$id', params: { id }, replace: true })
}
