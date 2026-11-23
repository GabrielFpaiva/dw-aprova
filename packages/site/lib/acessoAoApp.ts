export const CAMPANHA_DO_ACESSO = 'home-acesso-app'

const CHAVE = 'dw-acesso-liberado'
const WEB_PADRAO = 'https://dw-aprova-app.vercel.app/?instalar=1'
const APP_STORE = 'https://apps.apple.com/br/app/dw-aprova/id6836589472'

// Storage pode lançar (modo privado, cookies bloqueados): nesse caso o acesso volta a estar travado.
export function lerLiberado(armazem?: Pick<Storage, 'getItem'>): boolean {
	try {
		return (armazem ?? localStorage).getItem(CHAVE) === '1'
	} catch {
		return false
	}
}

export function gravarLiberado(armazem?: Pick<Storage, 'setItem'>): void {
	try {
		;(armazem ?? localStorage).setItem(CHAVE, '1')
	} catch {}
}

export function linksDoAcesso(
	env: { apk?: string; web?: string } = { apk: process.env.NEXT_PUBLIC_APK_URL },
): { apk?: string; ios: string; web: string } {
	return { ...(env.apk ? { apk: env.apk } : {}), ios: APP_STORE, web: env.web || WEB_PADRAO }
}

export function ehIphone(userAgent: string, maxTouchPoints = 0): boolean {
	// iPadOS 13+ se apresenta como Macintosh
	return /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)
}
