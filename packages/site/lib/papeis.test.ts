import { describe, expect, it } from 'bun:test'
import {
	PAPEL_LEGIVEL as DO_SEM_PERMISSAO,
	papelLegivel as papelDoSemPermissao,
} from '../app/dwhub/sem-permissao/mapaPapeis'
import { PAPEL_LEGIVEL as DA_SIDEBAR, ehPapelConhecido, papelLegivel } from './papeis'

describe('papéis na tela', () => {
	it('o Gerente tem nome, e os administradores não existem mais', () => {
		expect(papelLegivel('GERENTE')).toBe('Gerente')
		expect(Object.keys(DA_SIDEBAR).sort()).toEqual(['CORRESPONDENTE', 'CORRETOR', 'GERENTE'])
	})

	/**
	 * Task 59: o Dono virou Gerente, mas a trilha guarda o papel da época (`autor_papel = 'DONO'`), e o
	 * papel antigo tem de sair com o nome de hoje. Fora da lista de papéis: o convite não oferece `DONO`.
	 */
	it('o DONO dos eventos antigos sai como Gerente, sem voltar à lista', () => {
		expect(papelLegivel('DONO')).toBe('Gerente')
		expect(ehPapelConhecido('DONO')).toBe(true)
		expect(ehPapelConhecido('ADMIN_IMOVEIS')).toBe(false)
		expect(Object.keys(DA_SIDEBAR)).not.toContain('DONO')
	})

	/**
	 * Task 68: o financeiro é papel interno, com nome na trilha, na equipe e no "sem permissão", mas não
	 * aparece no convite ainda (decisão 10 da supertask de 29/09): fica fora de `PAPEL_LEGIVEL`.
	 */
	it('o financeiro tem nome, sem entrar na lista do convite', () => {
		expect(papelLegivel('FINANCEIRO')).toBe('Financeiro')
		expect(ehPapelConhecido('FINANCEIRO')).toBe(true)
		expect(Object.keys(DA_SIDEBAR)).not.toContain('FINANCEIRO')
		expect(papelDoSemPermissao('FINANCEIRO')).toBe('Financeiro')
	})

	/** As duas cópias são congeladas de propósito (ver o comentário delas); têm de continuar iguais. */
	it('as duas cópias dizem o mesmo', () => {
		expect(DO_SEM_PERMISSAO).toEqual(DA_SIDEBAR)
	})
})
