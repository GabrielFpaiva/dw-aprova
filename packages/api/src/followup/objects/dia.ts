/**
 * O dia civil do negócio. Fortaleza e João Pessoa estão em -03:00 o ano inteiro (ver
 * `hub/objects/Relogio.ts`): "hoje" é o dia de lá, e não o de UTC, que vira às 21 h locais.
 */
const FUSO_MS = 3 * 60 * 60 * 1000
const DIA_MS = 24 * 60 * 60 * 1000

/** De quanto em quanto tempo o follow-up volta (decisão 13: "+30 dias"). */
export const INTERVALO_DO_FOLLOW_UP_DIAS = 30

/** `aaaa-mm-dd` do dia de Fortaleza que contém `instante`. */
export function diaNoNegocio(instante: Date): string {
	return new Date(instante.getTime() - FUSO_MS).toISOString().slice(0, 10)
}

/** `dia` (`aaaa-mm-dd`) mais `dias` dias de calendário. */
export function somarDias(dia: string, dias: number): string {
	return new Date(new Date(`${dia}T00:00:00.000Z`).getTime() + dias * DIA_MS).toISOString().slice(0, 10)
}
