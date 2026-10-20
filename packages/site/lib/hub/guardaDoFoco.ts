'use client'

import { Component, type ReactNode } from 'react'

interface Focado {
	isConnected: boolean
	disabled?: boolean
}

/**
 * O foco que a ação derrubou: o elemento que o tinha antes do commit saiu da página ou desligou (`disabled`), e o
 * navegador o largou no `body` (ou o deixou no controle desligado, que não age mais).
 */
export function focoCaiu(antes: Focado | null, ativo: unknown, body: unknown): boolean {
	if (!antes || antes === body) return false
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
	getSnapshotBeforeUpdate(): Element | null {
		return document.activeElement
	}

	componentDidUpdate(_props: unknown, _estado: unknown, antes: Element | null) {
		if (focoCaiu(antes, document.activeElement, document.body)) this.props.destino()?.focus()
	}

	render() {
		return this.props.children
	}
}
