import { DeviceMobile } from '@phosphor-icons/react'
import { useState, useSyncExternalStore } from 'react'
import { Aviso } from './Aviso'
import { Botao } from './Botao'

const CHAVE = 'instalar-dispensado'

/** `beforeinstallprompt` não está no lib.dom: só o que o aviso usa. */
export type EventoDeInstalar = { prompt: () => Promise<unknown>; userChoice?: Promise<unknown> }

// O Chrome pode disparar o evento antes do React montar: o módulo o guarda desde o `main.tsx`.
let guardado: EventoDeInstalar | null = null
// `/?instalar=1` cai em `/` e a rota redireciona (a busca some): o pedido é lido uma vez, na abertura.
let pedido = false
export const pedidoDeInstalar = () => pedido
const ouvintes = new Set<() => void>()
const avisar = () => {
	for (const o of ouvintes) o()
}
export const limparInstalacao = () => {
	guardado = null
	avisar()
}
export function capturarInstalacao(alvo: Window): () => void {
	pedido = new URLSearchParams(alvo.location?.search ?? '').get('instalar') === '1'
	const aoEvento = (e: Event) => {
		e.preventDefault()
		guardado = e as unknown as EventoDeInstalar
		avisar()
	}
	alvo.addEventListener('beforeinstallprompt', aoEvento)
	alvo.addEventListener('appinstalled', limparInstalacao)
	return () => {
		alvo.removeEventListener('beforeinstallprompt', aoEvento)
		alvo.removeEventListener('appinstalled', limparInstalacao)
	}
}
export const eventoGuardado = () => guardado
const assinar = (f: () => void) => {
	ouvintes.add(f)
	return () => void ouvintes.delete(f)
}

/** Chrome só deixa um `prompt()` por evento: depois da escolha o aviso some. */
export async function instalar(evento: EventoDeInstalar) {
	try {
		await evento.prompt()
		await evento.userChoice
	} catch {
		// prompt() rejeitado (já usado ou sem gesto): só descarta o evento
	} finally {
		limparInstalacao()
	}
}

export function ehIphone(userAgent: string, maxTouchPoints = 0): boolean {
	// iPadOS 13+ se apresenta como Macintosh
	return /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)
}

export function deveMostrarInstalar(e: {
	pedido: boolean
	standalone: boolean
	dispensado: boolean
}): boolean {
	return e.pedido && !e.standalone && !e.dispensado
}

const lerDispensado = () => {
	try {
		return localStorage.getItem(CHAVE) === '1'
	} catch {
		return false
	}
}

const estaInstalado = () =>
	window.matchMedia?.('(display-mode: standalone)').matches === true ||
	(navigator as { standalone?: boolean }).standalone === true

/** Só a vista: o Android com o evento tem o botão, o iPhone tem os passos. */
export function PainelDeInstalar({
	iphone,
	evento,
	aoInstalar,
	aoDispensar,
}: {
	iphone: boolean
	evento: EventoDeInstalar | null
	aoInstalar?: () => void
	aoDispensar: () => void
}) {
	if (!iphone && !evento) return null
	return (
		// no topo: embaixo ficaria sobre a barra de abas, que nem toda tela tem
		<div className="topo-seguro fixed inset-x-0 top-0 z-50 border-divider border-b bg-surface">
			<div className="flex flex-col gap-3 p-4">
				<Aviso
					tom="informacao"
					icone={DeviceMobile}
					acao={
						iphone && (
							<ol className="list-decimal ps-5 font-semibold text-corpo text-navy leading-aviso">
								<li>Toque em Compartilhar</li>
								<li>Role e toque em Adicionar à tela de início</li>
								<li>Confirme em Adicionar</li>
							</ol>
						)
					}
				>
					{iphone ? 'Para instalar no iPhone:' : 'Instale o app no seu celular.'}
				</Aviso>
				{evento && (
					<Botao tamanho="medio" onClick={aoInstalar}>
						Instalar
					</Botao>
				)}
				<Botao variante="secundario" tamanho="medio" onClick={aoDispensar}>
					Agora não
				</Botao>
			</div>
		</div>
	)
}

/** Aparece só com `?instalar=1` (o link da landing): o `beforeinstallprompt` só dispara na origem do app. */
export function InstalarNoCelular() {
	const [aberto] = useState(() =>
		deveMostrarInstalar({ pedido, standalone: estaInstalado(), dispensado: lerDispensado() }),
	)
	const [oculto, setOculto] = useState(false)
	const evento = useSyncExternalStore(assinar, eventoGuardado)
	if (!aberto || oculto) return null
	return (
		<PainelDeInstalar
			iphone={ehIphone(navigator.userAgent, navigator.maxTouchPoints)}
			evento={evento}
			aoInstalar={() => evento && void instalar(evento)}
			aoDispensar={() => {
				try {
					localStorage.setItem(CHAVE, '1')
				} catch {}
				setOculto(true)
			}}
		/>
	)
}
