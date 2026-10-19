/**
 * `EstadoCivil` da API (`cliente/enums`): declarado no cadastro da A14 desde a task 57, ou na B09 (task
 * 105). Ele decide a certidão da segunda leva.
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

/**
 * A certidão que a segunda leva pede (task 105), a mesma régua de `certidaoDo` na API: a união estável pede
 * a de nascimento, porque o estado civil legal segue solteiro.
 */
export function textoDaSegundaLeva(estado: EstadoCivil): string {
	return estado === 'SOLTEIRO' || estado === 'UNIAO_ESTAVEL'
		? 'A segunda leva pede a certidão de nascimento.'
		: 'A segunda leva pede a certidão de estado civil: a de casamento, com a averbação do divórcio ou do óbito quando houver.'
}

/** "Casado(a)", ou nulo para quem não declarou (todo cliente de antes da task 57). */
export function rotuloDoEstadoCivil(estado: string | null | undefined): string | null {
	if (!estado) return null
	return ehEstadoCivil(estado) ? ROTULO[estado] : null
}
