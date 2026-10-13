'use client'

import { X } from 'lucide-react'
import Link from 'next/link'
import { useRef } from 'react'
import type { ParDoEvento } from '@/lib/hub/leituraDaAuditoria'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from '../Dialogo'
import { TIPO_DO_EVENTO, type TipoEventoAuditoria } from '../ListaDeEventos'

export interface DetalheDoEventoProps {
	tipo: TipoEventoAuditoria
	titulo: string
	/** "20/08/2026 · 08:20" */
	quando: string
	autor: { nome: string; perfil: string | null }
	cliente: string | null
	/** O complemento da linha da A12 (`alvoDoEvento`). */
	alvo: string
	/** A tela do registro, quando o Gerente a abre (`destinoDoEvento`). */
	destino: { rotulo: string; href: string } | null
	/** O que a trilha gravou (`paresDoEvento`). */
	pares: ParDoEvento[]
	aoFechar?: () => void
}

function Par({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
	return (
		<div>
			<dt>{rotulo}</dt>
			<dd>{children}</dd>
		</div>
	)
}

/**
 * A12.1 · Detalhe do evento (Fl2H2), o painel à direita que o "Ver detalhe" da linha abre (task 28,
 * decisão de 12/10): o que a lista já tem, sem leitura nova e sem endereço próprio. A lista continua
 * atrás; Esc e "Fechar" voltam a ela.
 */
export function DetalheDoEvento(props: DetalheDoEventoProps) {
	const tipo = TIPO_DO_EVENTO[props.tipo]
	const painel = useRef<HTMLDivElement>(null)
	const ids = useIdsDoDialogo()
	useFocoDoDialogo(painel, { aoCancelar: props.aoFechar })
	return (
		<FundoDoDialogo className="dwhub-fundo-lateral">
			<CartaoDoDialogo
				ref={painel}
				className="dwhub-painel-lateral"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
				tabIndex={-1}
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-icone-tonal" data-tom={tipo.tom} data-tamanho="44">
						<tipo.icone size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>{props.titulo}</h2>
						<p id={ids.subtitulo}>{props.quando}</p>
					</div>
					<button
						type="button"
						className="dwhub-dialogo-fechar"
						data-slot="painel-lateral-fechar"
						aria-label="Fechar"
						onClick={props.aoFechar}
					>
						<X size={18} />
					</button>
				</header>
				<div className="dwhub-painel-lateral-corpo">
					<section aria-labelledby={`${ids.titulo}-evento`}>
						<h3 id={`${ids.titulo}-evento`}>Evento</h3>
						<dl className="dwhub-pares">
							<Par rotulo="Quem">
								{props.autor.perfil ? `${props.autor.nome} · ${props.autor.perfil}` : props.autor.nome}
							</Par>
							{props.cliente ? <Par rotulo="Cliente">{props.cliente}</Par> : null}
							{props.alvo ? <Par rotulo="Sobre">{props.alvo}</Par> : null}
							{props.destino ? (
								<Par rotulo="Registro">
									<Link className="dwhub-link" data-slot="link" href={props.destino.href}>
										{props.destino.rotulo}
									</Link>
								</Par>
							) : null}
						</dl>
					</section>
					{props.pares.length > 0 ? (
						<section aria-labelledby={`${ids.titulo}-dados`}>
							<h3 id={`${ids.titulo}-dados`}>Dados registrados</h3>
							<dl className="dwhub-pares">
								{props.pares.map((par, i) => (
									// a mesma chave não se repete num objeto, mas o rótulo pode (chave crua igual a um rótulo)
									// biome-ignore lint/suspicious/noArrayIndexKey: a ordem é a gravada e não muda com o painel aberto
									<Par key={i} rotulo={par.rotulo}>
										{par.inteiro ? <span title={par.inteiro}>{par.valor}</span> : par.valor}
									</Par>
								))}
							</dl>
						</section>
					) : null}
				</div>
				<p className="dwhub-painel-lateral-nota">Nenhum registro pode ser editado ou apagado.</p>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}
