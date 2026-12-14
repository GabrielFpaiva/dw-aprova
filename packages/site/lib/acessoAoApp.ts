/** O app instalado é só pelas lojas: o download direto do APK não volta (decisão do Gabriel, 02/12). */
const LINKS = {
	android: 'https://play.google.com/store/apps/details?id=br.com.dwimoveisjp.app',
	ios: 'https://apps.apple.com/br/app/dw-aprova/id6836589472',
	web: 'https://dw-aprova-app.vercel.app/?instalar=1',
}

/** A seção com as duas lojas e a versão web: existe na home e no `/seu-apartamento`. */
export const SECAO_DE_BAIXAR = '#baixar'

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

/**
 * O "Baixar o app" das páginas (task da LP, 14/12): no celular abre a loja dele num toque; no computador não há loja
 * para abrir, e o botão desce até a seção que mostra as duas lojas e a versão web.
 */
export function linkDoBotao(userAgent: string, maxTouchPoints = 0): string {
	const loja = linkDoAparelho(userAgent, maxTouchPoints)
	return loja === LINKS.web ? SECAO_DE_BAIXAR : loja
}
