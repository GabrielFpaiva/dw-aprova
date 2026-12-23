import type { RegrasDaDistribuicao } from './RegrasDaDistribuicao'

/** João Pessoa não tem horário de verão: o fuso é -03:00 o ano inteiro (como `meta/objects/Mes.ts`). */
const FUSO_MS = 3 * 60 * 60 * 1000
const HORA_MS = 60 * 60 * 1000
const DIA_MS = 24 * HORA_MS
const MINUTO_MS = 60 * 1000

type Horario = Pick<RegrasDaDistribuicao, 'abreAs' | 'fechaAs'>

/** A meia-noite local (como instante) do dia local que contém `instante`. */
function meiaNoiteLocal(instante: Date): number {
	const local = instante.getTime() - FUSO_MS
	return local - (((local % DIA_MS) + DIA_MS) % DIA_MS) + FUSO_MS
}

/** O horário da distribuição contém `instante`: das `abreAs` (inclusive) às `fechaAs` (exclusive), todos os dias. */
export function dentroDoHorario(instante: Date, { abreAs, fechaAs }: Horario): boolean {
	const desdeAMeiaNoite = instante.getTime() - meiaNoiteLocal(instante)
	return desdeAMeiaNoite >= abreAs * HORA_MS && desdeAMeiaNoite < fechaAs * HORA_MS
}

/**
 * Os minutos de `de` a `ate` que caem dentro do horário. É o relógio da cobrança: o lead aceito às 19h50 conta 10
 * minutos até as 20h e volta a contar às 8h do dia seguinte, sem cobrar o corretor de noite.
 */
export function minutosNoHorario(de: Date, ate: Date, { abreAs, fechaAs }: Horario): number {
	if (ate.getTime() <= de.getTime()) return 0
	let total = 0
	for (let dia = meiaNoiteLocal(de); dia < ate.getTime(); dia += DIA_MS) {
		const inicio = Math.max(dia + abreAs * HORA_MS, de.getTime())
		const fim = Math.min(dia + fechaAs * HORA_MS, ate.getTime())
		if (fim > inicio) total += fim - inicio
	}
	return Math.floor(total / MINUTO_MS)
}

/**
 * A próxima abertura depois de `instante` (as `abreAs` de hoje, se ainda não chegaram; senão as de amanhã). É a volta
 * da pausa "até amanhã" e da pausa automática: quem saiu às 15 h volta às 8 h do dia seguinte.
 */
export function proximaAbertura(instante: Date, { abreAs }: Pick<RegrasDaDistribuicao, 'abreAs'>): Date {
	const hoje = meiaNoiteLocal(instante) + abreAs * HORA_MS
	return new Date(hoje > instante.getTime() ? hoje : hoje + DIA_MS)
}
