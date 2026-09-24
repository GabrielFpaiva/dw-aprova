/**
 * O link do WhatsApp do cliente (`https://wa.me/55…`), ou null sem telefone utilizável. O telefone
 * vem com DDD (`CadastrarCliente` exige); quem gravou com o 55 não ganha um segundo.
 */
export function linkDoWhatsApp(telefone: string | null | undefined): string | null {
	const digitos = (telefone ?? '').replace(/\D/g, '')
	const semPais = digitos.startsWith('55') && digitos.length > 11 ? digitos.slice(2) : digitos
	return semPais.length >= 10 ? `https://wa.me/55${semPais}` : null
}
