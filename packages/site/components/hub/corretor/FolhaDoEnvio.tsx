'use client'

import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Botao } from '../Botao'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from '../Dialogo'

export interface FolhaDoEnvioProps {
	nome: string
	/** "2 quartos em Mangabeira"; sem ele, a linha não aparece. */
	procura?: string | null
	/** "Use seu FGTS na entrada"; sem ele, a linha não aparece. */
	anuncio?: string | null
	/** "3:12", pelo relógio do servidor (`contagemDoPrazo`). */
	tempo: string
	/** A resposta em voo: o botão dela gira, o outro espera, e a folha não fecha. */
	respondendo?: 'aceite' | 'recusa' | null
	/** A resposta que não chegou à API: a folha fica, para tentar de novo. */
	erro?: string
	aoAceitar?: () => void
	aoRecusar?: () => void
	/** Esc, ✕ e o toque fora. Não recusa: o envio segue no painel até expirar. */
	aoFechar?: () => void
	focoDeRetorno?: () => HTMLElement | null
}

/**
 * A folha sobe sozinha, e o dedo pode já estar a caminho: com dois envios, o segundo toque no Aceitar do primeiro caía
 * no Aceitar do seguinte, e o corretor aceitava um lead que não leu. No primeiro segundo ela não responde ao toque; o
 * Esc responde, porque não recusa nada.
 */
export const ESPERA_DO_TOQUE_MS = 1_000

/** B02 no celular · a folha que sobe quando chega um lead (aUQW4, task 130.7). Sem renda nem restrição: ele não aceitou ainda. */
export function FolhaDoEnvio(props: FolhaDoEnvioProps) {
	const cartao = useRef<HTMLDivElement>(null)
	const ids = useIdsDoDialogo()
	const respondendo = props.respondendo ?? null
	const bloqueado = respondendo !== null
	const [pronta, setPronta] = useState(false)
	useEffect(() => {
		const espera = setTimeout(() => setPronta(true), ESPERA_DO_TOQUE_MS)
		return () => clearTimeout(espera)
	}, [])
	useFocoDoDialogo(cartao, {
		aoCancelar: props.aoFechar,
		bloqueado,
		focoDeRetorno: props.focoDeRetorno,
	})

	// numa ref: a função nasce a cada segundo da contagem, e o ouvinte não precisa renascer junto
	const fechar = useRef(props.aoFechar)
	fechar.current = bloqueado || !pronta ? undefined : props.aoFechar
	useEffect(() => {
		// só o toque no próprio fundo: o aviso flutuante, acima dele, não fecha a folha
		const aoClicar = (evento: MouseEvent) => {
			const fundo = cartao.current?.parentElement
			if (fundo && evento.target === fundo) fechar.current?.()
		}
		document.addEventListener('click', aoClicar)
		return () => document.removeEventListener('click', aoClicar)
	}, [])

	const dados = [
		['Nome', props.nome],
		['Procura', props.procura],
		['Anúncio', props.anuncio],
	].filter((linha): linha is [string, string] => !!linha[1])

	return (
		<FundoDoDialogo className="dwhub-folha-do-envio-fundo">
			<CartaoDoDialogo
				ref={cartao}
				className="dwhub-dialogo dwhub-folha-do-envio"
				data-slot="folha-do-envio"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
				aria-busy={bloqueado || undefined}
				tabIndex={-1}
			>
				<header className="dwhub-folha-do-envio-topo">
					<div className="dwhub-folha-do-envio-titulo">
						<h2 id={ids.titulo}>Lead novo para você</h2>
						<button
							type="button"
							className="dwhub-dialogo-fechar"
							aria-label="Fechar sem responder"
							aria-disabled={bloqueado || !pronta || undefined}
							onClick={bloqueado || !pronta ? undefined : props.aoFechar}
						>
							<X size={20} aria-hidden />
						</button>
					</div>
					{/* `timer` não é região viva: o leitor de tela lê quando chega nele, e não a cada segundo */}
					<p className="dwhub-folha-do-envio-prazo" role="timer">
						<strong>{props.tempo}</strong> para aceitar
					</p>
				</header>
				<dl className="dwhub-folha-do-envio-dados" id={ids.subtitulo}>
					{dados.map(([rotulo, valor]) => (
						<div key={rotulo}>
							<dt>{rotulo}</dt>
							<dd>{valor}</dd>
						</div>
					))}
				</dl>
				{props.erro ? (
					<p className="dwhub-erro" role="alert">
						{props.erro}
					</p>
				) : null}
				<div className="dwhub-folha-do-envio-acoes">
					<Botao
						variante="primario"
						carregando={respondendo === 'aceite'}
						inerte={!pronta || respondendo === 'recusa'}
						aoClicar={props.aoAceitar}
					>
						Aceitar
					</Botao>
					<Botao
						variante="secundario"
						carregando={respondendo === 'recusa'}
						inerte={!pronta || respondendo === 'aceite'}
						aoClicar={props.aoRecusar}
					>
						Recusar
					</Botao>
				</div>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}
