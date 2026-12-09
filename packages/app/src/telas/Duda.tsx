import { PaperPlaneRight } from '@phosphor-icons/react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { MESES_DE_GUARDA } from '../../../api/src/atendimento/objects/guarda'
import {
	type ConversaComADuda,
	esperandoADuda,
	PAGINA_DE_PRIVACIDADE,
	TAMANHO_DA_MENSAGEM,
} from '../lib/duda'
import { BarraDeBaixo } from '../ui/BarraDeBaixo'
import { Botao, BotaoLink } from '../ui/Botao'
import { Apoio, Titulo } from '../ui/Tela'

const PARA_FORA = { target: '_blank', rel: 'noopener noreferrer' }

/**
 * O aviso antes da conversa. A Apple (5.1.2(i)) pede dizer para onde o dado vai e ter a permissão antes de mandá-lo a uma IA
 * de terceiro: nada sai do aparelho antes do "Concordo".
 */
export function AvisoDaDuda({ aoAceitar, aoIr }: { aoAceitar: () => void; aoIr: (caminho: string) => void }) {
	return (
		<main className="topo-seguro flex h-full flex-col bg-bg-warm">
			<div data-rola className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pt-8 pb-6">
				<Titulo menor>Antes de falar com a Duda</Titulo>
				<Apoio>
					A Duda é uma assistente de inteligência artificial. Ela tira dúvidas sobre os imóveis e sobre a
					compra, e pode errar.
				</Apoio>
				<Apoio>
					Para ela responder, as suas mensagens vão para a Anthropic, uma empresa dos Estados Unidos. Elas
					também ficam guardadas no sistema da DW por {MESES_DE_GUARDA} meses.
				</Apoio>
				<Apoio>
					A Duda não vê o seu CPF, os seus documentos nem a sua compra. Não escreva esses dados na conversa.
				</Apoio>
				<a
					href={PAGINA_DE_PRIVACIDADE}
					{...PARA_FORA}
					className="py-3 font-bold text-corpo text-green-dark underline"
				>
					Como cuidamos dos seus dados
				</a>
				<div className="mt-auto">
					<Botao onClick={aoAceitar}>Concordo e quero conversar</Botao>
				</div>
			</div>
			<BarraDeBaixo ativa="duda" aoIr={aoIr} />
		</main>
	)
}

/** A conversa. O WhatsApp fica sempre no pé, e embaixo da fala quando a Duda chama ou não consegue responder. */
export function Duda({
	conversa,
	urlDoWhatsapp,
	aoEnviar,
	aoIr,
}: {
	conversa: ConversaComADuda
	urlDoWhatsapp: string
	aoEnviar: (texto: string) => void
	aoIr: (caminho: string) => void
}) {
	const [texto, setTexto] = useState('')
	const fim = useRef<HTMLDivElement>(null)
	const esperando = esperandoADuda(conversa)
	// biome-ignore lint/correctness/useExhaustiveDependencies: rola quando chega fala nova
	useEffect(() => {
		fim.current?.scrollIntoView({ block: 'end' })
	}, [conversa.falas.length])

	const enviar = (evento: FormEvent) => {
		evento.preventDefault()
		const aparado = texto.trim()
		if (!aparado || esperando) return
		setTexto('')
		aoEnviar(aparado)
	}
	const parado = esperando || !texto.trim()
	return (
		<main className="topo-seguro flex h-full flex-col bg-bg-warm">
			<header className="shrink-0 px-6 pt-4 pb-3">
				<h1 className="font-bold text-ink text-titulo-menor">Duda</h1>
				<p className="text-ink-soft text-nota">Assistente automática da DW</p>
			</header>
			<div
				data-rola
				role="log"
				aria-label="Conversa com a Duda"
				className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pb-3"
			>
				<p className="max-w-[85%] self-start rounded-campo bg-surface px-4 py-3 text-corpo text-ink">
					Oi! Sou a Duda. Pode perguntar sobre os imóveis da DW ou sobre como comprar o seu.
				</p>
				{conversa.falas.map((fala, i) => (
					<div
						// biome-ignore lint/suspicious/noArrayIndexKey: a lista só cresce no fim
						key={i}
						className={`flex flex-col gap-2 ${fala.de === 'pessoa' ? 'items-end' : 'items-start'}`}
					>
						<p
							className={`max-w-[85%] whitespace-pre-wrap break-words rounded-campo px-4 py-3 text-corpo text-ink ${fala.de === 'pessoa' ? 'bg-green-soft' : 'bg-surface'}`}
						>
							<span className="sr-only">{fala.de === 'pessoa' ? 'Você: ' : 'Duda: '}</span>
							{fala.texto}
						</p>
						{fala.whatsapp && (
							<BotaoLink href={urlDoWhatsapp} {...PARA_FORA} tamanho="pequeno">
								Continuar no WhatsApp
							</BotaoLink>
						)}
					</div>
				))}
				{esperando && <p className="text-ink-soft text-nota">A Duda está escrevendo…</p>}
				<div ref={fim} />
			</div>
			<form onSubmit={enviar} className="flex shrink-0 items-center gap-2 px-6 pt-2">
				<input
					aria-label="Sua mensagem"
					placeholder="Escreva sua dúvida"
					autoComplete="off"
					enterKeyHint="send"
					maxLength={TAMANHO_DA_MENSAGEM}
					value={texto}
					onChange={evento => setTexto(evento.target.value)}
					className="h-13 min-w-0 flex-1 rounded-campo bg-surface-warm px-4 text-campo text-ink outline-none placeholder:text-ink-soft focus:border-2 focus:border-navy"
				/>
				<button
					type="submit"
					aria-label="Enviar"
					aria-disabled={parado || undefined}
					className="flex size-13 shrink-0 items-center justify-center rounded-campo bg-green-dark text-surface aria-disabled:bg-border aria-disabled:text-ink-soft"
				>
					<PaperPlaneRight weight="bold" size={22} aria-hidden="true" />
				</button>
			</form>
			<a
				href={urlDoWhatsapp}
				{...PARA_FORA}
				className="flex h-12 shrink-0 items-center justify-center font-bold text-green-dark text-nota underline"
			>
				Falar com uma pessoa no WhatsApp
			</a>
			<BarraDeBaixo ativa="duda" aoIr={aoIr} />
		</main>
	)
}
