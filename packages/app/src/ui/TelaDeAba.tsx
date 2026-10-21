import type { ReactNode } from 'react'
import { type Aba, BarraDeBaixo } from './BarraDeBaixo'

/**
 * O esqueleto das telas com a barra de baixo (19, 19.1, 20 e 22 do pen): o título 32/700 com o respiro do pen (6 em
 * cima, 14 embaixo), o conteúdo que rola e a barra no pé. Cada tela dá o próprio respiro ao conteúdo.
 */
export function TelaDeAba({
	titulo,
	aba,
	aoIr,
	children,
}: {
	titulo: string
	aba: Aba
	aoIr: (caminho: string) => void
	children: ReactNode
}) {
	return (
		<main className="tela-da-janela topo-seguro flex h-full flex-col bg-bg-warm">
			<div className="px-6 pt-1.5 pb-3.5">
				<h1 className="font-bold text-ink text-titulo leading-natural">{titulo}</h1>
			</div>
			<div className="miolo-que-rola flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
			<BarraDeBaixo ativa={aba} aoIr={aoIr} />
		</main>
	)
}
