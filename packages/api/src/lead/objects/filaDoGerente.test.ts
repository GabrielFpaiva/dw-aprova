import { describe, expect, it } from 'bun:test'
import { ESTADOS_DA_FILA } from '@hub/repositories'
import { ESTADOS_NA_FILA_DO_GERENTE } from './filaDoGerente'

describe('fila do Gerente', () => {
	/** A escrita (delegar, triar pela C01) confere a mesma régua que a A02 e a C01 leem. */
	it('os estados são os da leitura da A02', () => {
		expect(ESTADOS_NA_FILA_DO_GERENTE.map(String).sort()).toEqual(ESTADOS_DA_FILA.map(String).sort())
	})
})
