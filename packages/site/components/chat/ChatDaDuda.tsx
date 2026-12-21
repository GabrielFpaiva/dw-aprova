'use client'

import { MessageCircle, Send, X } from 'lucide-react'
import Image from 'next/image'
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { IconeZap } from '@/components/hero/icones'
import {
	balaoVisto,
	CONVERSA_VAZIA,
	type ConversaNoAparelho,
	chatLigado,
	dispensarBalao,
	ESPERA_DO_BALAO_MS,
	gravarConversa,
	lerConversa,
	perguntar,
	TEXTOS_DO_CHAT as T,
	TAMANHO_DA_MENSAGEM,
	WHATSAPP_DO_CHAT,
} from '@/lib/chat'

/**
 * A janela da Duda no site (spec `2026-12-08-duda-no-site-e-no-app-design.md`). O botão só aparece com a API dizendo que o chat
 * está ligado. O aviso de que ela é automática e de para onde vão as mensagens fica na tela antes da primeira (C-7). O WhatsApp
 * aparece embaixo da fala em que a Duda chama alguém ou não consegue responder, e a foto dela marca as falas dela (Gabriel, 21/12).
 *
 * `<dialog>` modal: o foco preso, o Esc e a volta do foco ao botão são do navegador.
 */
/** A foto da Duda ao lado da fala dela; no meio de um grupo de falas dela, o espaço fica e a foto não repete. */
function FotoDaDuda({ visivel }: { visivel: boolean }) {
	return visivel ? (
		<Image className="chat-foto" src="/mascotes/duda-rosto.png" alt="" width={32} height={32} />
	) : (
		<span className="chat-foto" aria-hidden="true" />
	)
}

export function ChatDaDuda() {
	const dialogo = useRef<HTMLDialogElement>(null)
	const fim = useRef<HTMLDivElement>(null)
	const [ligado, setLigado] = useState(false)
	const [conversa, setConversa] = useState<ConversaNoAparelho>(CONVERSA_VAZIA)
	const [texto, setTexto] = useState('')
	const [esperando, setEsperando] = useState(false)
	const [balao, setBalao] = useState(false)

	useEffect(() => {
		setConversa(lerConversa())
		chatLigado().then(setLigado)
	}, [])

	useEffect(() => {
		if (!ligado || balaoVisto()) return
		const espera = setTimeout(() => setBalao(true), ESPERA_DO_BALAO_MS)
		return () => clearTimeout(espera)
	}, [ligado])

	// biome-ignore lint/correctness/useExhaustiveDependencies: rola quando chega fala nova ou a espera começa
	useEffect(() => {
		fim.current?.scrollIntoView({ block: 'end' })
	}, [conversa, esperando])

	if (!ligado) return null

	const fecharBalao = () => {
		setBalao(false)
		dispensarBalao()
	}
	const abrir = () => {
		// quem abre antes de o balão aparecer já conheceu a Duda: a espera que sobrou não o mostra por cima
		fecharBalao()
		dialogo.current?.showModal()
		fim.current?.scrollIntoView({ block: 'end' })
	}

	const guardar = (nova: ConversaNoAparelho) => {
		setConversa(nova)
		gravarConversa(nova)
	}

	const enviar = async () => {
		const aparado = texto.trim()
		if (!aparado || esperando) return
		const comPergunta: ConversaNoAparelho = {
			...conversa,
			falas: [...conversa.falas, { de: 'pessoa', texto: aparado }],
		}
		setTexto('')
		setEsperando(true)
		guardar(comPergunta)
		guardar(await perguntar(comPergunta))
		setEsperando(false)
	}

	const aoEnviar = (evento: FormEvent) => {
		evento.preventDefault()
		void enviar()
	}
	/** Enter manda e Shift+Enter quebra a linha. No meio de um acento ou de uma sugestão do teclado, o Enter é dele. */
	const aoTeclar = (evento: KeyboardEvent) => {
		if (evento.key !== 'Enter' || evento.shiftKey || evento.nativeEvent.isComposing) return
		evento.preventDefault()
		void enviar()
	}

	return (
		<>
			<button
				type="button"
				className="chat-abrir btn btn-cta btn-pill"
				aria-haspopup="dialog"
				onClick={abrir}
			>
				<MessageCircle size={22} aria-hidden="true" />
				{T.abrir}
			</button>
			{balao && !balaoVisto() && (
				<div className="chat-balao">
					<button type="button" onClick={abrir}>
						{T.balao}
					</button>
					<button
						type="button"
						className="chat-balao-fechar"
						aria-label="Dispensar a Duda"
						onClick={fecharBalao}
					>
						<X size={18} aria-hidden="true" />
					</button>
				</div>
			)}

			{/* biome-ignore lint/a11y/useKeyWithClickEvents: o clique é no fundo; pelo teclado, o Esc do <dialog> fecha */}
			<dialog
				ref={dialogo}
				className="chat"
				aria-labelledby="chat-titulo"
				onClick={evento => evento.target === evento.currentTarget && evento.currentTarget.close()}
			>
				<div className="chat-janela">
					<header className="chat-topo">
						<div>
							<h2 id="chat-titulo">{T.titulo}</h2>
							<p>{T.apresentacao}</p>
						</div>
						<button
							type="button"
							className="chat-fechar"
							aria-label="Fechar o chat"
							onClick={() => dialogo.current?.close()}
						>
							<X size={24} aria-hidden="true" />
						</button>
					</header>

					<div className="chat-falas" role="log" aria-label="Conversa com a Duda">
						<p className="chat-aviso">
							A Duda responde com inteligência artificial e pode errar. As mensagens ficam guardadas e passam
							por empresas fora do Brasil. Não envie CPF, senha nem documento.{' '}
							<a href="/privacidade" target="_blank" rel="noreferrer">
								Como cuidamos dos seus dados
							</a>
						</p>
						<div className="chat-linha" data-de="duda">
							<FotoDaDuda visivel />
							<div className="chat-corpo">
								<p className="chat-fala">{T.saudacao}</p>
							</div>
						</div>
						{conversa.falas.map((fala, i) =>
							fala.de === 'pessoa' ? (
								// biome-ignore lint/suspicious/noArrayIndexKey: a lista só cresce no fim
								<div key={i} className="chat-linha" data-de="pessoa">
									<p className="chat-fala">
										<span className="chat-de">Você: </span>
										{fala.texto}
									</p>
								</div>
							) : (
								// biome-ignore lint/suspicious/noArrayIndexKey: a lista só cresce no fim
								<div key={i} className="chat-linha" data-de="duda">
									{/* a saudação conta como a fala de antes da primeira */}
									<FotoDaDuda visivel={(conversa.falas[i - 1]?.de ?? 'pessoa') === 'pessoa'} />
									<div className="chat-corpo">
										<p className="chat-fala">
											<span className="chat-de">Duda: </span>
											{fala.texto}
										</p>
										{fala.whatsapp && (
											<a
												className="chat-whatsapp"
												href={WHATSAPP_DO_CHAT}
												target="_blank"
												rel="noreferrer"
												aria-label={T.whatsapp}
											>
												<IconeZap tamanho={20} />
												WhatsApp
											</a>
										)}
									</div>
								</div>
							),
						)}
						{esperando && <p className="chat-escrevendo">{T.escrevendo}</p>}
						<div ref={fim} />
					</div>

					<form className="chat-campo" onSubmit={aoEnviar}>
						<textarea
							aria-label="Sua mensagem"
							placeholder="Escreva sua dúvida"
							rows={1}
							maxLength={TAMANHO_DA_MENSAGEM}
							value={texto}
							onChange={evento => setTexto(evento.target.value)}
							onKeyDown={aoTeclar}
						/>
						{/* `aria-disabled`, e não `disabled`: o nativo tira o foco do botão no meio da espera (Vigia na #427) */}
						<button type="submit" aria-label="Enviar" aria-disabled={esperando || !texto.trim() || undefined}>
							<Send size={20} aria-hidden="true" />
						</button>
					</form>
				</div>
			</dialog>
		</>
	)
}
