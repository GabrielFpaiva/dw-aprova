import type { ReactNode } from 'react'
import { BarraDeApp } from './BarraDeApp'

type Props = {
	voltar?: () => void
	/** O texto ao lado da seta (`Passo` do `Z3qyw`): de onde se volta, como "Minha compra" na 20.1. */
	rotuloDaBarra?: string
	/** O que vem entre a barra e o conteúdo (a faixa de aviso das variantes). */
	topo?: ReactNode
	children: ReactNode
	acoes?: ReactNode
	/** O espaço entre as ações: 12 no padrão, 14 na 03, 16 na 01. */
	gapDasAcoes?: 'gap-3' | 'gap-3.5' | 'gap-4'
}

/**
 * O esqueleto das telas da entrada (`04 · CPF`, `cRRk4`): barra de voltar, conteúdo, o espaço que empurra as ações para
 * o pé, e as ações com 24 dos lados e 28 embaixo. Cada tela traz o próprio bloco de conteúdo (o gap e o padding mudam).
 */
export function Tela({ voltar, rotuloDaBarra, topo, children, acoes, gapDasAcoes = 'gap-3' }: Props) {
	return (
		<main className="topo-seguro pe-seguro flex min-h-full flex-col bg-bg-warm">
			{voltar !== undefined && <BarraDeApp voltar={voltar} rotulo={rotuloDaBarra} />}
			{topo}
			{children}
			<div className="flex-1" />
			{acoes && <div className={`flex flex-col items-center px-6 pb-7 ${gapDasAcoes}`}>{acoes}</div>}
		</main>
	)
}

/** Título e apoio no padrão da `04 · CPF` (32/700 e 17/1,45). */
export function Titulo({ children, menor = false }: { children: ReactNode; menor?: boolean }) {
	return <h1 className={`font-bold text-ink ${menor ? 'text-titulo-menor' : 'text-titulo'}`}>{children}</h1>
}

export function Apoio({ children }: { children: ReactNode }) {
	return <p className="text-apoio text-ink-soft">{children}</p>
}
