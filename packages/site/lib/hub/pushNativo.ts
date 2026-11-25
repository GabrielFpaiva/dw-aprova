'use client'

import { useEffect } from 'react'
import { chamarApi } from './api'
import { navegar } from './navegacao'

/**
 * O push do Hub dentro do app iOS ou Android (`packages/hub`). O app é uma casca que abre este site, então
 * não há `@capacitor/*` no bundle: o Capacitor injeta `window.Capacitor` na página remota, e o plugin
 * de push chega por `Capacitor.Plugins`. Fora do app (navegador, PWA) o objeto não existe e nada roda.
 */
interface PluginDePush {
	checkPermissions(): Promise<{ receive: string }>
	requestPermissions(): Promise<{ receive: string }>
	register(): Promise<void>
	addListener(evento: string, f: (dado: never) => void): unknown
}

interface CapacitorDaCasca {
	getPlatform?: () => string
	isNativePlatform?: () => boolean
	Plugins?: { PushNotifications?: PluginDePush }
}

export function pushDaCasca(janela: { Capacitor?: CapacitorDaCasca }) {
	const cap = janela.Capacitor
	const plugin = cap?.Plugins?.PushNotifications
	if (!cap?.isNativePlatform?.() || !plugin) return null
	return { plugin, plataforma: cap.getPlatform?.() === 'ios' ? ('IOS' as const) : ('ANDROID' as const) }
}

/** Só abre tela do Hub: o `caminho` vem do push e a API é quem o monta, mas o app não segue endereço de fora. */
export function caminhoDoToque(dados: unknown): string | null {
	const caminho = (dados as { caminho?: unknown } | null)?.caminho
	if (typeof caminho !== 'string') return null
	return caminho.startsWith('/dwhub') && !caminho.startsWith('//') ? caminho : null
}

const CHAVE_DO_TOKEN = 'dwhub:token-do-push'

function guardarToken(token: string): void {
	try {
		window.localStorage.setItem(CHAVE_DO_TOKEN, token)
	} catch {
		// sem armazenamento, o aparelho só não é desvinculado ao sair
	}
}

/**
 * Chamado pelo `sair()`, com a sessão ainda viva: o aparelho deixa de receber os avisos de quem saiu
 * (num celular compartilhado o título do aviso apareceria na tela de bloqueio de quem entrou depois).
 * Nunca lança nem segura a saída além de 3 s.
 */
export async function removerPushDoHub(): Promise<void> {
	try {
		const token = window.localStorage.getItem(CHAVE_DO_TOKEN)
		if (!token) return
		window.localStorage.removeItem(CHAVE_DO_TOKEN)
		await Promise.race([
			chamarApi('/dispositivos-da-equipe/remocao', { metodo: 'POST', corpo: { token }, semReler: true }),
			new Promise(resolver => setTimeout(resolver, 3000)),
		])
	} catch {
		// a saída segue de qualquer jeito
	}
}

export async function iniciarPushDoHub(
	janela: { Capacitor?: CapacitorDaCasca },
	registrar: (token: string, plataforma: 'IOS' | 'ANDROID') => Promise<unknown>,
	abrir: (caminho: string) => void,
): Promise<void> {
	const casca = pushDaCasca(janela)
	if (!casca) return
	const { plugin, plataforma } = casca
	plugin.addListener('registration', ((t: { value: string }) => {
		// falha de rede aqui só adia: o token é mandado de novo na próxima abertura
		guardarToken(t.value)
		void registrar(t.value, plataforma).catch(() => undefined)
	}) as never)
	plugin.addListener('pushNotificationActionPerformed', ((a: { notification?: { data?: unknown } }) => {
		const caminho = caminhoDoToque(a.notification?.data)
		if (caminho) abrir(caminho)
	}) as never)
	let { receive } = await plugin.checkPermissions()
	if (receive !== 'granted' && receive !== 'denied') receive = (await plugin.requestPermissions()).receive
	if (receive === 'granted') await plugin.register()
}

/** Montado quando a sessão e o perfil já estão prontos: o `POST` precisa do token da sessão. */
export function useRegistrarPushDoHub(ativo: boolean): void {
	useEffect(() => {
		if (!ativo) return
		void iniciarPushDoHub(
			window as unknown as { Capacitor?: CapacitorDaCasca },
			(token, plataforma) =>
				chamarApi('/dispositivos-da-equipe', {
					metodo: 'POST',
					corpo: { token, plataforma },
					semReler: true,
				}),
			navegar,
		).catch(() => undefined)
	}, [ativo])
}
