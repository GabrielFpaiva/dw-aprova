import { describe, expect, it } from 'bun:test'
import {
	corpoDoConvite,
	dadosDoCorretorCompletos,
	errosDoCorretor,
	normalizarCreci,
} from './conviteDeCorretor'

const CORRETOR = {
	nome: ' Ana Souza ',
	email: ' ana@dwimoveisjp.com.br ',
	papel: 'CORRETOR',
	creci: ' creci-pb 12345-f ',
	whatsapp: '(83) 9 9912-4477',
	cpf: '529.982.247-25',
}

describe('hub · convite de corretor (D03, task 64)', () => {
	it('o CRECI vai como a API grava: aparado, espaço único, caixa alta', () => {
		expect(normalizarCreci(' creci-pb   12345-f ')).toBe('CRECI-PB 12345-F')
	})

	it('completo só com CRECI, WhatsApp com DDD e CPF que confere', () => {
		expect(dadosDoCorretorCompletos(CORRETOR)).toBe(true)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: '' })).toBe(false)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, whatsapp: '(83) 9 9912' })).toBe(false)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, cpf: '529.982.247-26' })).toBe(false)
	})

	/** As regras do `CreciSchema` da API (`equipe/objects/DadosDoCorretor.ts`). */
	it('o CRECI segue a regra da API: tem número, só letra, número, espaço, ponto, hífen e barra, até 20', () => {
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: 'CRECI-PB' })).toBe(false)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: '12345#F' })).toBe(false)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: `  ${'1'.repeat(20)}  ` })).toBe(true)
		expect(dadosDoCorretorCompletos({ ...CORRETOR, creci: '1'.repeat(21) })).toBe(false)
	})

	it('pinta o que já é erro, e não o que ainda está pela metade', () => {
		expect(errosDoCorretor({ creci: '', whatsapp: '', cpf: '' })).toEqual({})
		expect(errosDoCorretor({ creci: 'CRECI-PB', whatsapp: '(83) 9', cpf: '529.982' })).toEqual({})
		expect(errosDoCorretor({ creci: '12345#F', whatsapp: '', cpf: '529.982.247-26' })).toEqual({
			creci: 'Use só letras, números, espaço, ponto, hífen e barra.',
			cpf: 'CPF inválido. Confira os números.',
		})
		expect(errosDoCorretor({ creci: '1'.repeat(21), whatsapp: '', cpf: '' })).toEqual({
			creci: 'Use até 20 caracteres no CRECI.',
		})
	})

	it('o corpo leva os três sem máscara no convite de corretor', () => {
		expect(corpoDoConvite(CORRETOR)).toEqual({
			nome: 'Ana Souza',
			email: 'ana@dwimoveisjp.com.br',
			papel: 'CORRETOR',
			creci: 'CRECI-PB 12345-F',
			whatsapp: '83999124477',
			cpf: '52998224725',
		})
	})

	it('nos outros perfis o corpo não leva os três, nem o que ficou digitado', () => {
		expect(corpoDoConvite({ ...CORRETOR, papel: 'CORRESPONDENTE' })).toEqual({
			nome: 'Ana Souza',
			email: 'ana@dwimoveisjp.com.br',
			papel: 'CORRESPONDENTE',
		})
	})
})
