'use client'

import { Component, createElement, createRef, type ReactNode } from 'react'

interface Focado {
	isConnected: boolean
	disabled?: boolean
}

interface Snapshot {
	antes: Element | null
	dentro: boolean
}

/**
 * O foco que a ação derrubou: o elemento que o tinha antes do commit saiu da página ou desligou (`disabled`), e o
 * navegador o largou no `body` (ou o deixou no controle desligado, que não age mais). `dentro` é se ele estava na
 * subárvore da guarda, lido antes do commit (depois, o nó que saiu já não está nela): o que saiu de fora, como um
 * item da navbar, não é da guarda.
 */
export function focoCaiu(antes: Focado | null, ativo: unknown, body: unknown, dentro: boolean): boolean {
	if (!antes || antes === body || !dentro) return false
	if (antes.isConnected && !antes.disabled) return false
	return ativo === body || ativo === antes
}

/**
 * Leva o foco a `destino` quando um commit tira da página, ou desliga, o controle que o tinha (lista §6, #280 e
 * #134): na G02, a linha marcada, o botão do cabeçalho, a barra de filtros, um seletor que some e o "Ver mais".
 *
 * Classe porque só o `getSnapshotBeforeUpdate` lê o DOM antes das mutações do commit, e não tem hook equivalente: a
 * limpeza de um `useLayoutEffect` só alcança o nó que o próprio componente desmonta, e o seletor que some não expõe
 * o nó dele. A guarda só vê os commits em que ela re-renderiza: a tela que a usa a põe em volta do que a ação muda.
 */
export class GuardaDoFoco extends Component<{ destino: () => HTMLElement | null; children: ReactNode }> {
	// `display: contents` não gera caixa, mas o nó existe: `contains` funciona e o layout não muda (o `TelaHub` já faz igual)
	private raiz = createRef<HTMLDivElement>()

	getSnapshotBeforeUpdate(): Snapshot {
		const antes = document.activeElement
		return { antes, dentro: !!antes && !!this.raiz.current?.contains(antes) }
	}

	componentDidUpdate(_props: unknown, _estado: unknown, { antes, dentro }: Snapshot) {
		// sem rolar a página: o `focus()` padrão rola a tela até a lista, e ela sai do lugar (preventScroll, como o Dialogo: task 100)
		if (focoCaiu(antes, document.activeElement, document.body, dentro))
			this.props.destino()?.focus({ preventScroll: true })
	}

	render() {
		return createElement('div', { ref: this.raiz, style: { display: 'contents' } }, this.props.children)
	}
}
