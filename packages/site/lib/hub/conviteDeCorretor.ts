import { erroDoCpf, somenteDigitos } from './cadastroDeCliente'

/** O que o convite de corretor pede além de nome, e-mail e perfil (task 64). */
export interface DadosDoCorretorDigitados {
	creci: string
	whatsapp: string
	cpf: string
}

/** `MAXIMO_DO_CRECI` da API (`equipe/objects/DadosDoCorretor.ts`), contado depois de normalizar. */
export const MAXIMO_DO_CRECI = 20

/** Como o `CreciSchema` da API grava: aparado, espaço único, caixa alta. */
export function normalizarCreci(valor: string): string {
	return valor.trim().replace(/\s+/g, ' ').toUpperCase()
}

const SEM_NUMERO = 'Informe o número do CRECI.'

/** A regra do `CreciSchema`, na mesma ordem: a tela não manda o que a API recusa. */
function erroDoCreci(valor: string): string | undefined {
	const creci = normalizarCreci(valor)
	if (creci.length > MAXIMO_DO_CRECI) return `Use até ${MAXIMO_DO_CRECI} caracteres no CRECI.`
	if (!/^[0-9A-Z./ -]*$/.test(creci)) return 'Use só letras, números, espaço, ponto, hífen e barra.'
	if (!/\d/.test(creci)) return SEM_NUMERO
	return undefined
}

/** O `TelefoneSchema` da API: DDD e número, 10 ou 11 dígitos (a máscara não deixa passar de 11). */
function whatsappCompleto(valor: string): boolean {
	return somenteDigitos(valor).length >= 10
}

/**
 * O erro que já é erro enquanto se digita: caractere que o CRECI não aceita, CRECI longo demais, CPF
 * com os 11 dígitos que não conferem. O que ainda está pela metade (o CRECI sem número, o WhatsApp e o
 * CPF incompletos) não pinta o campo de vermelho no primeiro dígito; o botão de enviar fica desligado
 * até os três fecharem (`dadosDoCorretorCompletos`), e a ajuda de cada campo diz o que ele espera.
 */
export function errosDoCorretor(v: DadosDoCorretorDigitados): Partial<Record<'creci' | 'cpf', string>> {
	const erros: Partial<Record<'creci' | 'cpf', string>> = {}
	const creci = erroDoCreci(v.creci)
	if (creci && creci !== SEM_NUMERO) erros.creci = creci
	if (somenteDigitos(v.cpf).length === 11) {
		const cpf = erroDoCpf(v.cpf)
		if (cpf) erros.cpf = cpf.mensagem
	}
	return erros
}

export function dadosDoCorretorCompletos(v: DadosDoCorretorDigitados): boolean {
	return (
		v.creci.trim() !== '' &&
		erroDoCreci(v.creci) === undefined &&
		whatsappCompleto(v.whatsapp) &&
		erroDoCpf(v.cpf) === undefined
	)
}

/**
 * O corpo do `POST /equipe/convites`. CRECI, WhatsApp e CPF só no convite de corretor, sem máscara: nos
 * outros perfis a API os descartaria, e o que ficou digitado antes de trocar o perfil não vai.
 */
export function corpoDoConvite(
	v: DadosDoCorretorDigitados & { nome: string; email: string; papel: string },
): Record<string, string> {
	const base = { nome: v.nome.trim(), email: v.email.trim(), papel: v.papel }
	if (v.papel !== 'CORRETOR') return base
	return {
		...base,
		creci: normalizarCreci(v.creci),
		whatsapp: somenteDigitos(v.whatsapp),
		cpf: somenteDigitos(v.cpf),
	}
}
