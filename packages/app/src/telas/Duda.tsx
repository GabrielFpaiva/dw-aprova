import { PaperPlaneRight, WhatsappLogo } from '@phosphor-icons/react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { MESES_DE_GUARDA } from '../../../api/src/atendimento/objects/guarda'
import {
	type ConversaComADuda,
	esperandoADuda,
	PAGINA_DE_PRIVACIDADE,
	TAMANHO_DA_MENSAGEM,
} from '../lib/duda'
import { BarraDeBaixo } from '../ui/BarraDeBaixo'
import { Botao } from '../ui/Botao'
import { Apoio, Titulo } from '../ui/Tela'

const PARA_FORA = { target: '_blank', rel: 'noopener noreferrer' }

/** A foto da Duda ao lado da fala dela, para a pessoa ver que quem responde é a assistente (Gabriel, 21/12). */
function FotoDaDuda({ visivel }: { visivel: boolean }) {
	// no meio de um grupo de falas dela, o espaço fica e a foto não repete
	return visivel ? (
		<img src="/mascote/duda-rosto.png" alt="" className="size-8 shrink-0 rounded-full" />
	) : (
		<span className="size-8 shrink-0" aria-hidden="true" />
	)
}

const FALA = 'max-w-[85%] whitespace-pre-wrap break-words rounded-campo px-4 py-3 text-corpo text-ink'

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

/** A conversa. O WhatsApp aparece embaixo da fala quando a Duda chama ou não consegue responder. */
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
				<div className="flex items-start gap-2">
					<FotoDaDuda visivel />
					<p className={`${FALA} bg-surface`}>
						Oi! Sou a Duda. Pode perguntar sobre os imóveis da DW ou sobre como comprar o seu.
					</p>
				</div>
				{conversa.falas.map((fala, i) =>
					fala.de === 'pessoa' ? (
						// biome-ignore lint/suspicious/noArrayIndexKey: a lista só cresce no fim
						<div key={i} className="flex flex-col items-end">
							<p className={`${FALA} bg-green-soft`}>
								<span className="sr-only">Você: </span>
								{fala.texto}
							</p>
						</div>
					) : (
						// biome-ignore lint/suspicious/noArrayIndexKey: a lista só cresce no fim
						<div key={i} className="flex items-start gap-2">
							{/* a abertura conta como a fala de antes da primeira */}
							<FotoDaDuda visivel={(conversa.falas[i - 1]?.de ?? 'pessoa') === 'pessoa'} />
							<div className="flex min-w-0 flex-1 flex-col items-start gap-1">
								<p className={`${FALA} bg-surface`}>
									<span className="sr-only">Duda: </span>
									{fala.texto}
								</p>
								{fala.whatsapp && (
									<a
										href={urlDoWhatsapp}
										{...PARA_FORA}
										aria-label="Continuar no WhatsApp"
										className="flex min-h-12 items-center gap-1.5 font-bold text-corpo text-green-dark underline"
									>
										<WhatsappLogo weight="fill" size={20} aria-hidden="true" />
										WhatsApp
									</a>
								)}
							</div>
						</div>
					),
				)}
				{esperando && <p className="text-ink-soft text-nota">A Duda está escrevendo…</p>}
				<div ref={fim} />
			</div>
			<form onSubmit={enviar} className="flex shrink-0 items-center gap-2 px-6 pt-2 pb-3">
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
			<BarraDeBaixo ativa="duda" aoIr={aoIr} />
		</main>
	)
}
