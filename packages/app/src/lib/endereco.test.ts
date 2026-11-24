import { describe, expect, it } from 'bun:test'
import { enderecoCompleto, linkDoMapa } from './endereco'

const completo = {
	logradouro: 'Rua das Flores',
	numero: '120',
	bairro: 'Bessa',
	cidade: 'João Pessoa',
	uf: 'PB',
	cep: '58000000',
}

describe('enderecoCompleto', () => {
	it('rua, número, bairro, cidade e UF', () => {
		expect(enderecoCompleto(completo)).toBe('Rua das Flores, 120 – Bessa, João Pessoa/PB')
	})

	it('sem número, a rua fica sem vírgula', () => {
		expect(enderecoCompleto({ ...completo, numero: '' })).toBe('Rua das Flores – Bessa, João Pessoa/PB')
	})

	it('só o bairro (como o cadastro de produção hoje)', () => {
		expect(enderecoCompleto({ ...completo, logradouro: '', numero: '', cidade: '', uf: '' })).toBe('Bessa')
	})

	it('UF sem cidade não aparece sozinha', () => {
		expect(enderecoCompleto({ ...completo, logradouro: ' ', cidade: '' })).toBe('Bessa')
	})

	it('número sem rua não aparece sozinho', () => {
		expect(enderecoCompleto({ ...completo, logradouro: '', bairro: '' })).toBe('João Pessoa/PB')
	})

	it('nada preenchido é null', () => {
		expect(
			enderecoCompleto({ logradouro: '', numero: ' ', bairro: '', cidade: '', uf: 'PB', cep: '' }),
		).toBeNull()
	})
})

describe('linkDoMapa', () => {
	it('procura o nome do empreendimento com o endereço no Google Maps', () => {
		expect(linkDoMapa('Vila Real', 'Bessa, João Pessoa/PB')).toBe(
			'https://www.google.com/maps/search/?api=1&query=Vila%20Real%2C%20Bessa%2C%20Jo%C3%A3o%20Pessoa%2FPB',
		)
	})
})
