import { DeviceMobile } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Aviso } from './Aviso'
import { Botao } from './Botao'

const CHAVE = 'instalar-dispensado'

/** `beforeinstallprompt` não está no lib.dom: só o que o aviso usa. */
export type EventoDeInstalar = { prompt: () => Promise<unknown> }

export function ehIphone(userAgent: string): boolean {
	return /iPhone|iPad|iPod/i.test(userAgent)
}

export function deveMostrarInstalar(e: { busca: string; standalone: boolean; dispensado: boolean }): boolean {
	return new URLSearchParams(e.busca).get('instalar') === '1' && !e.standalone && !e.dispensado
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
	aoDispensar,
}: {
	iphone: boolean
	evento: EventoDeInstalar | null
	aoDispensar: () => void
}) {
	if (!iphone && !evento) return null
	return (
		<div className="fixed inset-x-0 bottom-0 z-50 flex flex-col gap-3 p-4">
			<Aviso tom="informacao" icone={DeviceMobile}>
				{iphone
					? 'Para instalar: 1. toque em Compartilhar. 2. Role e toque em Adicionar à tela de início. 3. Confirme em Adicionar.'
					: 'Instale o app no seu celular.'}
			</Aviso>
			{evento && (
				<Botao tamanho="medio" onClick={() => void evento.prompt()}>
					Instalar
				</Botao>
			)}
			<Botao variante="secundario" tamanho="medio" onClick={aoDispensar}>
				Agora não
			</Botao>
		</div>
	)
}

/** Aparece só com `?instalar=1` (o link da landing): o `beforeinstallprompt` só dispara na origem do app. */
export function InstalarNoCelular() {
	const [aberto] = useState(() =>
		deveMostrarInstalar({ busca: location.search, standalone: estaInstalado(), dispensado: lerDispensado() }),
	)
	const [oculto, setOculto] = useState(false)
	const [evento, setEvento] = useState<EventoDeInstalar | null>(null)
	useEffect(() => {
		if (!aberto) return
		const aoEvento = (e: Event) => {
			e.preventDefault()
			setEvento(e as unknown as EventoDeInstalar)
		}
		window.addEventListener('beforeinstallprompt', aoEvento)
		return () => window.removeEventListener('beforeinstallprompt', aoEvento)
	}, [aberto])
	if (!aberto || oculto) return null
	return (
		<PainelDeInstalar
			iphone={ehIphone(navigator.userAgent)}
			evento={evento}
			aoDispensar={() => {
				try {
					localStorage.setItem(CHAVE, '1')
				} catch {}
				setOculto(true)
			}}
		/>
	)
}
