import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
	PAPEL_LEGIVEL as DO_SEM_PERMISSAO,
	papelLegivel as papelDoSemPermissao,
} from '../app/dwhub/sem-permissao/mapaPapeis'
import { PAPEL_LEGIVEL as DA_SIDEBAR, ehPapelConhecido, papelLegivel } from './papeis'

describe('papéis na tela', () => {
	it('o Gerente tem nome, e os administradores não existem mais', () => {
		expect(papelLegivel('GERENTE')).toBe('Gerente')
		expect(Object.keys(DA_SIDEBAR).sort()).toEqual(['CORRESPONDENTE', 'CORRETOR', 'FINANCEIRO', 'GERENTE'])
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
	 * Task 69: com a fila do financeiro no Hub, o papel entra no convite (`PAPEIS_CONVIDAVEIS` da API), e
	 * a lista do convite é `PAPEL_LEGIVEL`. O teste lê a lista da API: a tela não oferece o que ela recusa.
	 */
	it('o financeiro tem nome e entra na lista do convite, a mesma da API', () => {
		expect(papelLegivel('FINANCEIRO')).toBe('Financeiro')
		expect(ehPapelConhecido('FINANCEIRO')).toBe(true)
		expect(papelDoSemPermissao('FINANCEIRO')).toBe('Financeiro')
		const papel = readFileSync(
			join(import.meta.dir, '..', '..', 'api', 'src', 'shared', 'auth', 'Papel.ts'),
			'utf-8',
		)
		const convidaveis = /PAPEIS_CONVIDAVEIS = \[([^\]]*)\]/.exec(papel)?.[1] ?? ''
		expect([...convidaveis.matchAll(/Papel\.(\w+)/g)].map(m => m[1]).sort()).toEqual(
			Object.keys(DA_SIDEBAR).sort(),
		)
	})

	/** As duas cópias são congeladas de propósito (ver o comentário delas); têm de continuar iguais. */
	it('as duas cópias dizem o mesmo', () => {
		expect(DO_SEM_PERMISSAO).toEqual(DA_SIDEBAR)
	})
})
