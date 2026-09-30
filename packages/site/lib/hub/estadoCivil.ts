/**
 * `EstadoCivil` da API (`cliente/enums`): declarado no cadastro da A14 desde a task 57, no lugar da
 * certidão de estado civil, que virou opcional.
 */
export type EstadoCivil = 'SOLTEIRO' | 'CASADO' | 'UNIAO_ESTAVEL' | 'DIVORCIADO' | 'VIUVO'

/** As opções do campo "Estado civil" da A14, na ordem da API. */
export const ESTADOS_CIVIS: { valor: EstadoCivil; rotulo: string }[] = [
	{ valor: 'SOLTEIRO', rotulo: 'Solteiro(a)' },
	{ valor: 'CASADO', rotulo: 'Casado(a)' },
	{ valor: 'UNIAO_ESTAVEL', rotulo: 'União estável' },
	{ valor: 'DIVORCIADO', rotulo: 'Divorciado(a)' },
	{ valor: 'VIUVO', rotulo: 'Viúvo(a)' },
]

const ROTULO = Object.fromEntries(ESTADOS_CIVIS.map(e => [e.valor, e.rotulo])) as Record<EstadoCivil, string>

export function ehEstadoCivil(valor: string): valor is EstadoCivil {
	return valor in ROTULO
}

/** "Casado(a)", ou nulo para quem não declarou (todo cliente de antes da task 57). */
export function rotuloDoEstadoCivil(estado: string | null | undefined): string | null {
	if (!estado) return null
	return ehEstadoCivil(estado) ? ROTULO[estado] : null
}
