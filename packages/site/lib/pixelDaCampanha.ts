/** A medição é opcional; a captura do lead funciona com o Pixel bloqueado. */
export const CHAVE_CONSENTIMENTO = 'dw:anuncios:v1'
export type EscolhaDeMedicao = 'aceito' | 'recusado'

type FilaMeta = ((...args: unknown[]) => void) & {
	callMethod?: (...args: unknown[]) => void
	queue: unknown[][]
	push?: FilaMeta
	loaded: boolean
	version: string
}

declare global {
	interface Window {
		fbq?: FilaMeta
		_fbq?: FilaMeta
	}
}

export function pixelConfigurado(id: string | undefined): boolean {
	return /^\d{5,25}$/.test(id ?? '')
}

export function lerEscolha(storage: Pick<Storage, 'getItem'>): EscolhaDeMedicao | null {
	try {
		const valor = storage.getItem(CHAVE_CONSENTIMENTO)
		return valor === 'aceito' || valor === 'recusado' ? valor : null
	} catch {
		return null
	}
}

/** Sem matching de nome/telefone, eventos automáticos ou medição nas telas do Hub. */
export function criarPixelDaCampanha(id: string) {
	let permitido = false
	let iniciado = false
	let leadEnviado = false

	function consentir(aceito: boolean) {
		permitido = aceito && pixelConfigurado(id)
		if (!permitido) {
			if (iniciado) window.fbq?.('consent', 'revoke')
			return
		}
		if (iniciado) {
			window.fbq?.('consent', 'grant')
			return
		}
		if (!window.fbq) {
			const fila: FilaMeta = Object.assign(
				(...args: unknown[]) => {
					if (fila.callMethod) fila.callMethod(...args)
					else fila.queue.push(args)
				},
				{ queue: [] as unknown[][], loaded: true, version: '2.0' },
			)
			fila.push = fila
			window.fbq = fila
			window._fbq = fila
		}
		const fbq = window.fbq
		fbq('consent', 'grant')
		fbq('set', 'autoConfig', false, id)
		fbq('init', id)
		fbq('trackSingle', id, 'PageView')
		iniciado = true
		if (!document.getElementById('dw-meta-pixel')) {
			const script = document.createElement('script')
			script.id = 'dw-meta-pixel'
			script.async = true
			script.src = 'https://connect.facebook.net/en_US/fbevents.js'
			document.head.appendChild(script)
		}
	}

	async function registrarLead() {
		if (!permitido || !iniciado || leadEnviado) return
		leadEnviado = true
		window.fbq?.('trackSingle', id, 'Lead', { content_name: 'seu-apartamento' })
		// Pequena janela de envio antes da saída; não é garantia de entrega nem substitui CAPI.
		await new Promise(resolve => setTimeout(resolve, 350))
	}

	return { consentir, registrarLead }
}
