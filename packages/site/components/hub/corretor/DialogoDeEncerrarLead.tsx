'use client'

import { UserX } from 'lucide-react'
import { useRef } from 'react'
import { Botao } from '../Botao'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from '../Dialogo'

export interface DialogoDeEncerrarLeadProps {
	nome: string
	/** "CPF •••.318.•••-••"; o lead da captura, sem CPF, mostra o WhatsApp. */
	detalhe: string
	enviando?: boolean
	/** A recusa da API que deixa tentar de novo (a de rede); as de linha velha fecham o diálogo. */
	erro?: string
	aoCancelar?: () => void
	aoConfirmar?: () => void
	/** Onde o foco cai ao fechar: o lead encerrado perde o "Encerrar" que abriu o diálogo (`useFocoDoDialogo`). */
	focoDeRetorno?: () => HTMLElement | null
}

/**
 * B03.1 · Encerrar lead (C7IQs), o diálogo sobre a B02 (task 101, item 3). O lead sai da fila como Sem
 * possibilidade e o corretor pode reabrir. Montado à mão, e não com o `Dialogo`, porque o primário do pen
 * é o destrutivo (`fsoOG` em $danger); o comportamento é o do `DialogoDeEncerrarInteresse`: enviando, o
 * primário gira sem `disabled` nativo e o diálogo fica bloqueado (Cancelar desliga, Esc não fecha).
 */
export function DialogoDeEncerrarLead(props: DialogoDeEncerrarLeadProps) {
	const cartao = useRef<HTMLDivElement>(null)
	const ids = useIdsDoDialogo()
	useFocoDoDialogo(cartao, {
		aoCancelar: props.aoCancelar,
		bloqueado: props.enviando,
		focoDeRetorno: props.focoDeRetorno,
	})
	return (
		<FundoDoDialogo topo="195">
			<CartaoDoDialogo
				ref={cartao}
				className="dwhub-dialogo"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
				aria-busy={props.enviando || undefined}
				tabIndex={-1}
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom="danger">
						<UserX size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>Encerrar o lead de {props.nome}?</h2>
						<p id={ids.subtitulo}>{props.detalhe}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo" data-respiro="18">
					<p className="dwhub-dialogo-explicacao">
						Ele sai da fila de contato como Sem possibilidade. Você pode reabrir depois.
					</p>
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" desabilitado={props.enviando} aoClicar={props.aoCancelar}>
						Cancelar
					</Botao>
					<Botao variante="destrutivo" icone={UserX} carregando={props.enviando} aoClicar={props.aoConfirmar}>
						{props.enviando ? 'Encerrando…' : 'Encerrar'}
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}
