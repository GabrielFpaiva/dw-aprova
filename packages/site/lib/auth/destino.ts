/**
 * Para onde volta quem foi mandado ao login (task 43): sem sessão, o link do e-mail caía no login e,
 * depois de entrar, no início do Hub, e a pessoa tinha de achar o cliente de novo. O destino vai na URL
 * (`?destino=`), que sobrevive ao recarregar e ao 2FA.
 *
 * A URL é entrada de qualquer um: só passa um caminho do próprio Hub, lido pelo parser de URL do
 * navegador (que trata `//`, `\` e esquemas como ele trata ao navegar), e nunca uma rota de entrada,
 * para não voltar em círculo. O resto vira o início do Hub, como antes.
 */
const INICIO = '/dwhub'
const BASE = 'https://hub.invalid'
/**
 * As telas de entrada, fora do layout protegido; o convite é `/convite/[token]`. A ativação do 2FA
 * (task 101-F) entra aqui: como destino, mandaria quem já ativou o fator de volta a ela mesma. O aviso da
 * conta desativada (task 106.9) também: ele leva o destino, e a conta reativada voltaria a ele. E a tela de
 * recusa (`sem-permissao`): a conta desativada que saiu dela, reativada, não volta a uma recusa.
 */
const ENTRADAS = [
	'login',
	'duas-etapas',
	'ativar-duas-etapas',
	'convite',
	'recuperar-senha',
	'conta-desativada',
	'sem-permissao',
].map(tela => `${INICIO}/${tela}`)

export function destinoDepoisDoLogin(bruto: string | null): string {
	if (!bruto?.startsWith('/')) return INICIO
	let url: URL
	try {
		url = new URL(bruto, BASE)
	} catch {
		return INICIO
	}
	if (url.origin !== BASE) return INICIO
	const caminho = url.pathname
	if (caminho !== INICIO && !caminho.startsWith(`${INICIO}/`)) return INICIO
	if (ENTRADAS.some(entrada => caminho === entrada || caminho.startsWith(`${entrada}/`))) return INICIO
	return `${caminho}${url.search}${url.hash}`
}

/** A rota de entrada com o destino; sem ele quando é o início do Hub, para onde o login já leva. */
export function comDestino(entrada: string, destino: string): string {
	const valido = destinoDepoisDoLogin(destino)
	if (valido === INICIO) return entrada
	return `${entrada}${entrada.includes('?') ? '&' : '?'}destino=${encodeURIComponent(valido)}`
}

/** O destino que veio na query da tela de entrada (`location.search`), já validado. */
export function destinoDaBusca(busca: string): string {
	return destinoDepoisDoLogin(new URLSearchParams(busca).get('destino'))
}
