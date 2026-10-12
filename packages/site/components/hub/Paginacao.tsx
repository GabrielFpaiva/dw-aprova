'use client'

import { useEffect, useRef } from 'react'
import { type EstadoDaPaginacao, estadoDaPaginacao, type PaginaDaLista } from '@/lib/hub/paginacao'
import { Botao } from './Botao'

export interface PaginacaoProps {
	pagina: PaginaDaLista | undefined
	/** A A12 conta eventos; as outras listas, sem unidade. */
	unidade?: string
	aoIrPara?: (pagina: number) => void
}

/**
 * C · Paginação (u3vQjz, task 42): abaixo da tabela, "Mostrando 51–100 de 132" e os botões Anterior e
 * Próxima, desligados na primeira e na última página. Só aparece quando a lista passa de uma página.
 *
 * O botão desligado (`disabled`) perde o foco: quem chega à última página pelo teclado, com o foco na
 * Próxima, cairia no começo da tela. O foco passa ao outro botão, que continua ligado (review da #247,
 * seção 6 da `revisar-pr`). Só quando ele se perdeu: quem já foi para outro lugar fica onde está.
 */
export function Paginacao({ pagina, unidade, aoIrPara }: PaginacaoProps) {
	const estado: EstadoDaPaginacao | null = estadoDaPaginacao(pagina, unidade)
	const nav = useRef<HTMLElement>(null)
	/** O último botão acionado: é dele que o foco pode ter caído. */
	const acionado = useRef<'anterior' | 'proxima' | null>(null)
	const semAnterior = estado?.anterior === null
	const semProxima = estado?.proxima === null
	useEffect(() => {
		const desligou =
			acionado.current === 'proxima' ? semProxima : acionado.current === 'anterior' ? semAnterior : false
		if (!desligou) return
		// os dois botões, na ordem: Anterior e Próxima
		const outro = acionado.current === 'proxima' ? 0 : 1
		acionado.current = null
		const foco = document.activeElement
		if (foco && foco !== document.body) return
		nav.current?.querySelectorAll('button')[outro]?.focus()
	}, [semAnterior, semProxima])
	if (!estado) return null
	const ir = (qual: 'anterior' | 'proxima') => {
		const destino = estado[qual]
		if (destino === null) return
		acionado.current = qual
		aoIrPara?.(destino)
	}
	return (
		<nav ref={nav} className="dwhub-paginacao" aria-label="Páginas da lista">
			<p>{estado.texto}</p>
			<div className="dwhub-paginacao-botoes">
				<Botao variante="secundario" desabilitado={estado.anterior === null} aoClicar={() => ir('anterior')}>
					Anterior
				</Botao>
				<Botao variante="secundario" desabilitado={estado.proxima === null} aoClicar={() => ir('proxima')}>
					Próxima
				</Botao>
			</div>
		</nav>
	)
}
