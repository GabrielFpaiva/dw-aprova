export const CAMPANHA_DO_ACESSO = 'home-acesso-app'

const CHAVE = 'dw-acesso-liberado'
/** O app instalado é só pelas lojas: o download direto do APK não volta (decisão do Gabriel, 02/12). */
const LINKS = {
	android: 'https://play.google.com/store/apps/details?id=br.com.dwimoveisjp.app',
	ios: 'https://apps.apple.com/br/app/dw-aprova/id6836589472',
	web: 'https://dw-aprova-app.vercel.app/?instalar=1',
}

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

export const linksDoAcesso = () => LINKS

export function ehIphone(userAgent: string, maxTouchPoints = 0): boolean {
	// iPadOS 13+ se apresenta como Macintosh
	return /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)
}

/** A loja do aparelho; no computador, a versão web. */
export function linkDoAparelho(userAgent: string, maxTouchPoints = 0): string {
	if (ehIphone(userAgent, maxTouchPoints)) return LINKS.ios
	return /Android/i.test(userAgent) ? LINKS.android : LINKS.web
}
