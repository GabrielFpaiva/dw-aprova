import type { EstadoCivil } from '../api/tipos'

/**
 * As opções do estado civil da 05B e da 20.1: os valores do enum da API (`cliente/enums/EstadoCivil.ts`, na mesma
 * ordem) e os rótulos do Hub (`packages/site/lib/hub/estadoCivil.ts`), copiados. `estadoCivil.test.ts` compara a lista
 * com o enum, lendo o arquivo da API.
 */
export const ESTADOS_CIVIS: { valor: EstadoCivil; rotulo: string }[] = [
	{ valor: 'SOLTEIRO', rotulo: 'Solteiro(a)' },
	{ valor: 'CASADO', rotulo: 'Casado(a)' },
	{ valor: 'UNIAO_ESTAVEL', rotulo: 'União estável' },
	{ valor: 'DIVORCIADO', rotulo: 'Divorciado(a)' },
	{ valor: 'VIUVO', rotulo: 'Viúvo(a)' },
]

export function ehEstadoCivil(valor: string): valor is EstadoCivil {
	return ESTADOS_CIVIS.some(e => e.valor === valor)
}

/** O 400 do `PUT /cliente/estado-civil` e a guarda de quem toca sem ter escolhido (matriz da spec, "recusa"). */
export const TEXTO_DO_ESTADO_CIVIL_NAO_ESCOLHIDO = 'Escolha o estado civil.'

/** O que as opções de renda dizem enquanto o estado civil não foi escolhido (D-11). */
export const TEXTO_ESCOLHA_ANTES_O_ESTADO_CIVIL = 'Escolha antes o seu estado civil'
