/**
 * O instante das leituras do Hub. Existe para os testes fixarem "agora" — "semana" e "mês"
 * dependem dele, e um teste que dependa do relógio da máquina quebra no dia 1º.
 */
export abstract class Relogio {
	abstract agora(): Date
}

export class RelogioDoSistema extends Relogio {
	agora(): Date {
		return new Date()
	}
}

/**
 * Fortaleza não tem horário de verão desde 2012: o fuso é -03:00 o ano inteiro, então o
 * início do mês civil local é uma conta, sem tabela de fuso.
 */
const FUSO = '-03:00'

/** Início do mês civil de Fortaleza que contém `instante`, e o do mês seguinte. */
export function mesCivil(instante: Date, deslocamento = 0): { inicio: Date; fim: Date } {
	const local = new Date(instante.getTime() - 3 * 60 * 60 * 1000)
	const ano = local.getUTCFullYear()
	const mes = local.getUTCMonth() + deslocamento
	const inicio = (a: number, m: number) => {
		const d = new Date(Date.UTC(a, m, 1))
		return new Date(
			`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01T00:00:00${FUSO}`,
		)
	}
	return { inicio: inicio(ano, mes), fim: inicio(ano, mes + 1) }
}
