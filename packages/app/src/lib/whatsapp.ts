/**
 * A régua da API (`TelefoneComDdiSchema`, `api/src/shared/objects/Telefone.ts`): 10 ou 11 dígitos com DDD; o 55 da
 * frente sai só com 12 ou 13 (o número com DDI). O app não importa o schema (traria o zod ao pacote); o teste confere
 * as duas lado a lado.
 */
const semDdi = (texto: string) => {
	const d = texto.replace(/\D/g, '')
	return (d.length === 12 || d.length === 13) && d.startsWith('55') ? d.slice(2) : d
}

export function whatsappValido(texto: string): boolean {
	const d = semDdi(texto)
	return d.length === 10 || d.length === 11
}

/** A máscara da tela do contato (05K), como no desenho: "(83) 9 9999-0000" (celular) e "(83) 3222-5555" (fixo). */
export function formatarWhatsapp(texto: string): string {
	const d = semDdi(texto).slice(0, 11)
	if (d.length === 0) return ''
	if (d.length <= 2) return `(${d}`
	const ddd = `(${d.slice(0, 2)})`
	const resto = d.slice(2)
	if (d.length === 11) return `${ddd} ${resto[0]} ${resto.slice(1, 5)}-${resto.slice(5)}`
	if (resto.length <= 4) return `${ddd} ${resto}`
	return `${ddd} ${resto.slice(0, 4)}-${resto.slice(4)}`
}
