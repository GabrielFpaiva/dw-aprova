import { describe, expect, it } from 'bun:test'
import { PAPEL_LEGIVEL as DO_SEM_PERMISSAO } from '../app/dwhub/sem-permissao/mapaPapeis'
import { PAPEL_LEGIVEL as DA_SIDEBAR, papelLegivel } from './papeis'

describe('papéis na tela', () => {
	it('o Dono tem nome, e os administradores não existem mais', () => {
		expect(papelLegivel('DONO')).toBe('Dono')
		expect(Object.keys(DA_SIDEBAR).sort()).toEqual(['CORRESPONDENTE', 'CORRETOR', 'DONO'])
	})

	/** As duas cópias são congeladas de propósito (ver o comentário delas); têm de continuar iguais. */
	it('as duas cópias dizem o mesmo', () => {
		expect(DO_SEM_PERMISSAO).toEqual(DA_SIDEBAR)
	})
})
