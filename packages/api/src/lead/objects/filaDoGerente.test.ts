import { describe, expect, it } from 'bun:test'
import { ESTADOS_DA_FILA } from '@hub/repositories'
import { EstadoLead } from '@lead/enums'
import { ESTADOS_NA_FILA_DO_GERENTE } from './filaDoGerente'

describe('fila do Gerente', () => {
	/** A escrita (delegar, triar pela C01) confere a mesma régua que a A02 e a C01 leem. */
	it('os estados são os da leitura da A02', () => {
		expect(ESTADOS_NA_FILA_DO_GERENTE.map(String).sort()).toEqual(ESTADOS_DA_FILA.map(String).sort())
	})

	/**
	 * A lista é escrita à mão (task 63), e as duas de cima são a mesma: um estado novo do lead tem de ser
	 * classificado aqui, e não sair da fila calado (review do merge da #189).
	 */
	it('todo estado do lead está na fila, menos o encerrado sem possibilidade', () => {
		expect(ESTADOS_NA_FILA_DO_GERENTE.map(String).sort()).toEqual(
			Object.values(EstadoLead)
				.filter(e => e !== EstadoLead.SEM_POSSIBILIDADE)
				.map(String)
				.sort(),
		)
	})
})
