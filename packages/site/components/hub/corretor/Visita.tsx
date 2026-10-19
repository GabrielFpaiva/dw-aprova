'use client'

import {
	Bell,
	Calendar,
	CalendarCheck,
	CalendarClock,
	CalendarPlus,
	Check,
	CircleX,
	Clock3,
	MapPin,
	MessageSquareText,
	TriangleAlert,
} from 'lucide-react'
import { useRef } from 'react'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { Campo } from '../Campo'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from '../Dialogo'

/** O que o corretor está fazendo com a visita: agendar (B06) ou mexer numa que existe (B11/B13). */
export type ModoDaVisita = 'AGENDAR' | 'REAGENDAR' | 'CANCELAR'

export interface VisitaProps {
	modo: ModoDaVisita
	/** B06: "Letícia Prado · Vista Norte · T1 · 1104". B11/B13: "Visita de Ricardo Alencar". */
	titulo: string
	/** A linha sob o título: a unidade (B06) ou "Sexta, 05/09 às 16:00 · …" (B11/B13). */
	detalhe: string
	/** "05/09/2026" */
	data: string
	/** "15:00" */
	hora: string
	/** Só a B06 pergunta onde encontrar. */
	local?: string
	/** B06: observação para o cliente. B11/B13: motivo, que vai na mensagem. */
	texto: string
	salvando?: boolean
	erro?: string
	aoTrocarModo?: (modo: ModoDaVisita) => void
	aoMudarData?: (data: string) => void
	aoMudarHora?: (hora: string) => void
	aoMudarLocal?: (local: string) => void
	aoEscrever?: (texto: string) => void
	aoVoltar?: () => void
	aoConfirmar?: () => void
	/** Onde o foco cai ao fechar se a ação trocou os botões da linha que abriu o diálogo (`useFocoDoDialogo`). */
	focoDeRetorno?: () => HTMLElement | null
}

const ESCOLHAS: { modo: ModoDaVisita; titulo: string; detalhe: string }[] = [
	{ modo: 'REAGENDAR', titulo: 'Reagendar', detalhe: 'Escolher nova data e hora' },
	{ modo: 'CANCELAR', titulo: 'Cancelar a visita', detalhe: 'O horário fica livre e o cliente é avisado' },
]

/**
 * B06 · Agendar visita (sM7kR), B11 · Reagendar (KEwwl) e B13 · Cancelar (jPMvw) — um diálogo só,
 * porque no pen a B13 é a B11 com a outra opção marcada. O modo decide o cabeçalho, o rodapé e o
 * aviso; os campos de data e hora continuam à vista no cancelamento, como o pen os desenha.
 */
export function Visita(props: VisitaProps) {
	const agendando = props.modo === 'AGENDAR'
	const cancelando = props.modo === 'CANCELAR'
	const faltaMotivo = !agendando && !props.texto.trim()
	/** Onde o pen põe cada diálogo: a B06 e a B13 mais baixas, a B11 mais alta. */
	const topo = agendando ? '154' : cancelando ? '159' : '112'
	const cartao = useRef<HTMLDivElement>(null)
	const ids = useIdsDoDialogo()
	// task 46: Esc é o botão secundário ("Cancelar", "Manter a visita" ou "Voltar"), menos salvando
	useFocoDoDialogo(cartao, {
		aoCancelar: props.aoVoltar,
		bloqueado: props.salvando,
		focoDeRetorno: props.focoDeRetorno,
	})
	return (
		<FundoDoDialogo topo={topo}>
			<CartaoDoDialogo
				ref={cartao}
				className="dwhub-dialogo"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
				tabIndex={-1}
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom={agendando ? 'green' : 'warn'}>
						{agendando ? <CalendarPlus size={21} /> : <CalendarClock size={21} />}
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>{props.titulo}</h2>
						<p id={ids.subtitulo}>{props.detalhe}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo">
					{agendando ? null : (
						<fieldset className="dwhub-opcoes">
							<legend>O que você quer fazer</legend>
							{ESCOLHAS.map(escolha => (
								<label
									key={escolha.modo}
									className="dwhub-opcao"
									data-slot="opcao"
									data-respiro="64"
									data-escolhida={props.modo === escolha.modo || undefined}
									data-tom={escolha.modo === 'CANCELAR' ? 'danger' : undefined}
								>
									<input
										type="radio"
										name="modo-da-visita"
										value={escolha.modo}
										checked={props.modo === escolha.modo}
										onChange={() => props.aoTrocarModo?.(escolha.modo)}
									/>
									<span className="dwhub-opcao-marca">
										{props.modo === escolha.modo ? <Check size={12} strokeWidth={3} /> : null}
									</span>
									<span className="dwhub-opcao-copy">
										<strong>{escolha.titulo}</strong>
										<span>{escolha.detalhe}</span>
									</span>
								</label>
							))}
						</fieldset>
					)}
					{/* Cancelando não há novo horário a escolher: o pen esconde o par. */}
					{cancelando ? null : (
						<div className="dwhub-dialogo-par">
							<Campo
								rotulo={agendando ? 'Data' : 'Nova data'}
								icone={Calendar}
								value={props.data}
								onChange={e => props.aoMudarData?.(e.target.value)}
							/>
							<Campo
								rotulo={agendando ? 'Hora' : 'Nova hora'}
								icone={Clock3}
								value={props.hora}
								onChange={e => props.aoMudarHora?.(e.target.value)}
							/>
						</div>
					)}
					{agendando ? (
						<Campo
							rotulo="Ponto de encontro"
							icone={MapPin}
							value={props.local ?? ''}
							onChange={e => props.aoMudarLocal?.(e.target.value)}
						/>
					) : null}
					<AreaDeTexto
						rotulo={
							agendando ? 'Observação para o cliente (opcional)' : 'Motivo (vai na mensagem ao cliente)'
						}
						icone={MessageSquareText}
						altura={agendando ? 76 : 72}
						ajuda={props.erro}
						placeholder={agendando ? 'Levar documento com foto.' : undefined}
						value={props.texto}
						onChange={e => props.aoEscrever?.(e.target.value)}
					/>
					{agendando ? (
						<div className="dwhub-dialogo-aviso-duplo">
							<CalendarCheck size={19} />
							<span className="dwhub-opcao-copy">
								<strong>Abrir no Google Agenda com o evento preenchido</strong>
								<span>O cliente recebe confirmação, aviso 24 h antes e aviso 2 h antes.</span>
							</span>
						</div>
					) : cancelando ? (
						<p className="dwhub-nota" data-tom="danger" role="alert">
							<TriangleAlert size={18} />
							<span>
								O horário fica livre e o cliente recebe o aviso de cancelamento no app. Marcar de novo exige
								nova visita.
							</span>
						</p>
					) : (
						<p className="dwhub-nota" data-tom="navy" role="note">
							<Bell size={18} />
							<span>
								O cliente recebe o aviso de alteração no app, e os lembretes de 24 h e 2 h passam a valer para
								o novo horário.
							</span>
						</p>
					)}
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" desabilitado={props.salvando} aoClicar={props.aoVoltar}>
						{agendando ? 'Cancelar' : cancelando ? 'Manter a visita' : 'Voltar'}
					</Botao>
					<Botao
						variante={cancelando ? 'destrutivo' : 'primario'}
						icone={cancelando ? CircleX : CalendarCheck}
						desabilitado={faltaMotivo}
						carregando={props.salvando}
						aoClicar={props.aoConfirmar}
					>
						{props.salvando
							? 'Salvando…'
							: agendando
								? 'Agendar e avisar cliente'
								: cancelando
									? 'Cancelar a visita'
									: 'Salvar e avisar cliente'}
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}
