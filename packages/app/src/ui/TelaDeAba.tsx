import type { ReactNode } from 'react'
import { type Aba, BarraDeBaixo } from './BarraDeBaixo'

/** O esqueleto das telas com a barra de baixo (19, 20, 22): o título, o conteúdo que rola e a barra no pé. */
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
		<main className="topo-seguro flex h-full flex-col bg-bg-warm">
			<div className="px-6 pt-1">
				<h1 className="font-bold text-ink text-titulo">{titulo}</h1>
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pt-4 pb-6">{children}</div>
			<BarraDeBaixo ativa={aba} aoIr={aoIr} />
		</main>
	)
}
