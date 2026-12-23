'use client'

import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import {
	type DistribuicaoLida,
	explicacaoDoSelo,
	type OpcaoDaPausa,
	opcoesDoSelo,
	type RegrasDaDistribuicao,
	seloDaDistribuicao,
} from '@/lib/hub/distribuicao'

export interface SeloDaDistribuicaoProps {
	eu: NonNullable<DistribuicaoLida['eu']>
	regras: RegrasDaDistribuicao
	agora: Date
	/** A escolha em andamento: o menu fica, com o item inerte. */
	salvando?: OpcaoDaPausa | null
	erro?: string
	/** Resolve `true` quando a escolha foi salva: o menu fecha e o foco volta ao selo. */
	aoEscolher: (opcao: OpcaoDaPausa) => Promise<boolean> | void
	/** Só para a story e o teste: o menu já aberto. */
	abertoDeInicio?: boolean
}

/**
 * O selo fixo da barra do corretor (plano de 21/12): se ele está recebendo leads da distribuição automática ou pausado
 * até quando, e o menu para pausar 1 hora, pausar até amanhã ou voltar. Sem desenho no pen ainda: as medidas saem do
 * Selo e do menu do avatar (`dwhub-perfil-menu`), e a régua de fidelidade fica para quando o desenho existir.
 *
 * Como o menu do avatar, sem `role="menu"`: os itens são botões comuns, alcançáveis por Tab; o Esc e o toque fora
 * fecham, e o foco volta ao selo.
 */
export function SeloDaDistribuicao({
	eu,
	regras,
	agora,
	salvando = null,
	erro,
	aoEscolher,
	abertoDeInicio = false,
}: SeloDaDistribuicaoProps) {
	const [aberto, setAberto] = useState(abertoDeInicio)
	const container = useRef<HTMLDivElement>(null)
	const gatilho = useRef<HTMLButtonElement>(null)
	const idDoMenu = useId()
	const selo = seloDaDistribuicao(eu, agora)

	useEffect(() => {
		if (!aberto) return
		function aoTeclar(evento: KeyboardEvent) {
			if (evento.key !== 'Escape') return
			setAberto(false)
			gatilho.current?.focus()
		}
		function aoApontarFora(evento: PointerEvent) {
			if (!container.current?.contains(evento.target as Node)) setAberto(false)
		}
		document.addEventListener('keydown', aoTeclar)
		document.addEventListener('pointerdown', aoApontarFora)
		return () => {
			document.removeEventListener('keydown', aoTeclar)
			document.removeEventListener('pointerdown', aoApontarFora)
		}
	}, [aberto])

	return (
		<div className="dwhub-distribuicao" ref={container}>
			<button
				type="button"
				ref={gatilho}
				className="dwhub-distribuicao-selo dwhub-selo"
				data-tom={selo.tom}
				data-slot="selo-da-distribuicao"
				aria-haspopup="true"
				aria-expanded={aberto}
				aria-controls={aberto ? idDoMenu : undefined}
				onClick={() => setAberto(a => !a)}
			>
				{selo.rotulo}
				<ChevronDown size={14} aria-hidden />
			</button>
			{aberto ? (
				<div className="dwhub-perfil-menu dwhub-distribuicao-menu" id={idDoMenu}>
					<p className="dwhub-distribuicao-explicacao">
						<strong>Distribuição automática</strong>
						{explicacaoDoSelo(eu, regras)}
					</p>
					<hr className="dwhub-perfil-separador" />
					{opcoesDoSelo(eu.situacao).map(({ opcao, rotulo }) => (
						<button
							key={opcao}
							type="button"
							className="dwhub-perfil-item"
							data-destaque={opcao === 'VOLTAR' || undefined}
							aria-disabled={salvando !== null || undefined}
							aria-busy={salvando === opcao || undefined}
							onClick={async () => {
								if (salvando !== null) return
								if ((await aoEscolher(opcao)) === true) {
									setAberto(false)
									gatilho.current?.focus()
								}
							}}
						>
							{salvando === opcao ? 'Salvando…' : rotulo}
						</button>
					))}
					{erro ? (
						<p className="dwhub-erro" role="alert">
							{erro}
						</p>
					) : null}
				</div>
			) : null}
		</div>
	)
}
