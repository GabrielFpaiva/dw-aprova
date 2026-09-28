'use client'

import { ChevronDown, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export interface SeletorProps {
	icone: LucideIcon
	rotulo: string
	aoClicar?: () => void
	/**
	 * Com opções, o gatilho abre a lista e `aoEscolher` recebe o id escolhido (B10, 28/09: trocar o
	 * empreendimento). Sem opções, é o gatilho de antes e chama `aoClicar`.
	 */
	opcoes?: readonly { id: string; rotulo: string }[]
	aoEscolher?: (id: string) => void
	/** `chip`: o filtro menor da auditoria (A12 · Filtros, VyoRs) — raio 12, padding 14, texto secundário. */
	variante?: 'padrao' | 'chip'
}

/** Gatilho de filtro com seta (A01 · Filtro, XfLGW). */
export function Seletor({
	icone: Icone,
	rotulo,
	aoClicar,
	opcoes,
	aoEscolher,
	variante = 'padrao',
}: SeletorProps) {
	const chip = variante === 'chip'
	const [aberto, setAberto] = useState(false)
	const raiz = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (!aberto) return
		const fechar = (e: MouseEvent) => {
			if (!raiz.current?.contains(e.target as Node)) setAberto(false)
		}
		document.addEventListener('mousedown', fechar)
		return () => document.removeEventListener('mousedown', fechar)
	}, [aberto])

	const gatilho = (
		<button
			type="button"
			className="dwhub-seletor"
			data-slot="seletor"
			data-variante={variante}
			aria-haspopup={opcoes ? 'listbox' : undefined}
			aria-expanded={opcoes ? aberto : undefined}
			onClick={opcoes ? () => setAberto(a => !a) : aoClicar}
		>
			<Icone className="dwhub-seletor-icone" size={chip ? 16 : 17} />
			{rotulo}
			<ChevronDown className="dwhub-seletor-seta" size={chip ? 15 : 16} />
		</button>
	)
	if (!opcoes) return gatilho

	return (
		<div ref={raiz} className="dwhub-seletor-raiz">
			{gatilho}
			{aberto ? (
				<div className="dwhub-perfil-menu" role="listbox">
					{opcoes.map(o => (
						<button
							key={o.id}
							type="button"
							role="option"
							aria-selected={o.rotulo === rotulo}
							className="dwhub-perfil-item"
							onClick={() => {
								setAberto(false)
								aoEscolher?.(o.id)
							}}
						>
							{o.rotulo}
						</button>
					))}
				</div>
			) : null}
		</div>
	)
}
