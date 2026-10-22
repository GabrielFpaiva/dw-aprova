import { describe, expect, it } from 'bun:test'
import { EstadoCivil as DaApi } from '../../../api/src/cliente/enums/EstadoCivil'
import { ESTADOS_CIVIS, ehEstadoCivil, TEXTO_DO_ESTADO_CIVIL_NAO_ESCOLHIDO } from './estadoCivil'

describe('estado civil do app', () => {
	/** "Front mais frouxo que a API": a lista copiada tem de ter os mesmos valores do enum, na mesma ordem. */
	it('as opções são as do enum da API, na ordem', () => {
		expect(ESTADOS_CIVIS.map(e => e.valor)).toEqual(Object.values(DaApi))
	})

	it('os rótulos são os do Hub (lib/hub/estadoCivil.ts)', () => {
		expect(ESTADOS_CIVIS.map(e => e.rotulo)).toEqual([
			'Solteiro(a)',
			'Casado(a)',
			'União estável',
			'Divorciado(a)',
			'Viúvo(a)',
		])
	})

	it('reconhece só valor do enum', () => {
		for (const v of Object.values(DaApi)) expect(ehEstadoCivil(v)).toBe(true)
		for (const v of ['', 'casado', 'CASADA', 'toString', '__proto__', 'constructor'])
			expect(ehEstadoCivil(v)).toBe(false)
	})

	it('o texto do 400 é o da matriz', () => {
		expect(TEXTO_DO_ESTADO_CIVIL_NAO_ESCOLHIDO).toBe('Escolha o estado civil.')
	})
})
