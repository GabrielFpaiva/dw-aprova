/**
 * Máscaras de dado pessoal do Hub. Moram no back porque são regra (LGPD), não enfeite: o CPF
 * inteiro nunca sai numa leitura de lista. O formato é o do pen (`•••.482.•••-••`).
 */
export function mascararCpf(cpf: string): string {
	const digitos = cpf.replace(/\D/g, '')
	if (digitos.length !== 11) return '•••.•••.•••-••'
	return `•••.${digitos.slice(3, 6)}.•••-••`
}

/** `(83) 9••••-4821`: DDD, o primeiro dígito e os quatro últimos. */
export function mascararTelefone(telefone: string | null): string | null {
	if (!telefone) return null
	const digitos = telefone.replace(/\D/g, '')
	if (digitos.length < 10) return '(••) •••••-••••'
	return `(${digitos.slice(0, 2)}) ${digitos[2]}••••-${digitos.slice(-4)}`
}
