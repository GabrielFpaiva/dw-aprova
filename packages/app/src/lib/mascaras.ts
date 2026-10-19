export const limparCpf = (texto: string) => texto.replace(/\D/g, '').slice(0, 11)

export function formatarCpf(digitos: string): string {
	const d = limparCpf(digitos)
	if (d.length <= 3) return d
	if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
	if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
	return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}

/** A mesma regra do `CPFSchema` da API: 11 dígitos, não todos iguais, os dois verificadores certos. */
export function cpfValido(digitos: string): boolean {
	if (!/^\d{11}$/.test(digitos) || /^(\d)\1{10}$/.test(digitos)) return false
	const dv = (ate: number) => {
		let soma = 0
		for (let i = 0; i < ate; i++) soma += Number(digitos[i]) * (ate + 1 - i)
		const resto = (soma * 10) % 11
		return resto === 10 ? 0 : resto
	}
	return dv(9) === Number(digitos[9]) && dv(10) === Number(digitos[10])
}

/**
 * Só dígitos, até 6: o código colado com espaço ("123 456") ou numa frase ("Seu código é 123456.") vale. Quem limita
 * é esta função, e não um `maxLength` no campo, que cortaria o colado antes da limpeza (I14 da revisão do plano).
 */
export const limparCodigo = (texto: string) => texto.replace(/\D/g, '').slice(0, 6)

/** O teto do `EmailSchema` da API. */
export const EMAIL_MAXIMO = 160

/**
 * A regra do `z.email()` do Zod 4, que o `EmailSchema` da API usa, copiada como no site (`EMAIL_DA_API`): o app não
 * depende do Zod, e um teste compara as duas. Trocar o Zod da API pede conferir esta linha.
 */
const EMAIL_DA_API =
	/^(?!\.)(?!.*\.\.)([A-Za-z0-9_\x27+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/

/** Como a API trata o e-mail antes de validar: apara e baixa a caixa. */
export const limparEmail = (texto: string) => texto.trim().toLowerCase()

export function emailValido(texto: string): boolean {
	const email = limparEmail(texto)
	return email.length <= EMAIL_MAXIMO && EMAIL_DA_API.test(email)
}
