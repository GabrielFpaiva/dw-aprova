import { erroDoCpf, mascararTelefone, somenteDigitos } from './cadastroDeCliente'

/** O que o corretor informa ao aceitar o convite (task 64; no aceite desde 06/10). */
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

/**
 * A regra do `CreciSchema`, na mesma ordem: a tela não manda o que a API recusa. O teste lê a fonte da
 * API e compara as duas ("CRECI igual ao da API"): mudou de um lado, quebra.
 */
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

/** `novo` é `anterior` com um dígito a mais, em qualquer posição: uma tecla, e não uma colagem. */
function umaTecla(anterior: string, novo: string): boolean {
	if (novo.length !== anterior.length + 1) return false
	for (let i = 0; i < novo.length; i++) if (novo.slice(0, i) + novo.slice(i + 1) === anterior) return true
	return false
}

/**
 * A máscara do WhatsApp do convite: a da B14 (`mascararTelefone`), mais o país. O número copiado do
 * aplicativo vem como "+55 83 99912-4477", e a máscara de 11 dígitos guardaria "(55) 8 3999-1244".
 * Com 12 ou 13 dígitos começando por 55, o 55 é o país e sai. A exceção é a tecla a mais no campo
 * cheio com DDD 55 (RS), que também soma 12 dígitos começando por 55: essa fica de fora, como na B14.
 *
 * Só aqui, e não na `mascararTelefone`: ela recebe só o valor novo, e sem o anterior não separa a
 * colagem da tecla. A B14 e o "Novo lead" seguem como estão.
 */
export function mascararWhatsapp(valor: string, anterior: string): string {
	const digitos = somenteDigitos(valor)
	const comPais = (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')
	if (comPais && !umaTecla(somenteDigitos(anterior), digitos)) return mascararTelefone(digitos.slice(2))
	return mascararTelefone(valor)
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

/** O corpo do `POST /equipe/convites`: só nome, e-mail e perfil; os dados do corretor vêm no aceite. */
export function corpoDoConvite(v: { nome: string; email: string; papel: string }): Record<string, string> {
	return { nome: v.nome.trim(), email: v.email.trim(), papel: v.papel }
}

/** O que o corretor manda ao aceitar o convite (`POST /equipe/convites/:token/aceitar`), sem máscara. */
export function dadosParaAceitar(v: DadosDoCorretorDigitados): DadosDoCorretorDigitados {
	return { creci: normalizarCreci(v.creci), whatsapp: somenteDigitos(v.whatsapp), cpf: somenteDigitos(v.cpf) }
}

/**
 * O que o aceite manda (task 92, reunião de 08/10): todo papel informa o WhatsApp; o corretor, também o
 * CRECI e o CPF. Quem recusa a falta é a API (`WHATSAPP_OBRIGATORIO`, `DADOS_DO_CORRETOR_OBRIGATORIOS`).
 */
export function dadosDoAceite(
	pedeDadosDoCorretor: boolean,
	v: DadosDoCorretorDigitados,
): DadosDoCorretorDigitados | { whatsapp: string } {
	return pedeDadosDoCorretor ? dadosParaAceitar(v) : { whatsapp: somenteDigitos(v.whatsapp) }
}

/** O botão de criar o acesso só liga com o que o aceite pede preenchido. */
export function aceiteCompleto(pedeDadosDoCorretor: boolean, v: DadosDoCorretorDigitados): boolean {
	return pedeDadosDoCorretor ? dadosDoCorretorCompletos(v) : whatsappCompleto(v.whatsapp)
}
