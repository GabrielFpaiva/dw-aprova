import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { criarCliente, criarEmpreendimento, criarInteresse, TABELAS, truncar } from '@test/support'
import { DrizzleLeituraDoInteresseNoApp } from './DrizzleLeituraDoInteresseNoApp'

const ENDERECO = {
	logradouro: 'Rua A',
	numero: '1',
	bairro: 'Mangabeira',
	cidade: 'João Pessoa',
	uf: 'PB',
	cep: '58055000',
}

describe('DrizzleLeituraDoInteresseNoApp', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
	})

	it('o mais recente dos abertos, com o nome e o bairro do prédio', async () => {
		const cliente = await criarCliente()
		const velho = await criarEmpreendimento({ nome: 'Velho' })
		const novo = await criarEmpreendimento({ nome: 'Residencial Jardim Sul', endereco: ENDERECO })
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: null,
			empreendimentoId: velho.id,
			preferenciaAndar: 'TERREO',
			createdAt: new Date('2026-10-01T12:00:00Z'),
		})
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: null,
			empreendimentoId: novo.id,
			preferenciaAndar: 'ULTIMO',
			createdAt: new Date('2026-10-18T12:00:00Z'),
		})

		expect(await new DrizzleLeituraDoInteresseNoApp().ultimoAberto(cliente.id)).toEqual({
			empreendimentoId: novo.id,
			empreendimentoNome: 'Residencial Jardim Sul',
			bairro: 'Mangabeira',
			enviadoEm: new Date('2026-10-18T12:00:00Z'),
		})
	})

	it('o convertido e o não selecionado não contam (plano R3)', async () => {
		const cliente = await criarCliente()
		const predio = await criarEmpreendimento()
		for (const estado of ['CONVERTIDO', 'NAO_SELECIONADO'] as const)
			await criarInteresse({
				clienteId: cliente.id,
				unidadeId: null,
				empreendimentoId: predio.id,
				preferenciaAndar: 'TERREO',
				estado,
				encerradoEm: new Date(),
			})

		expect(await new DrizzleLeituraDoInteresseNoApp().ultimoAberto(cliente.id)).toBeNull()
	})

	it('o interesse de outro cliente não aparece', async () => {
		const cliente = await criarCliente()
		const outro = await criarCliente()
		const predio = await criarEmpreendimento()
		await criarInteresse({
			clienteId: outro.id,
			unidadeId: null,
			empreendimentoId: predio.id,
			preferenciaAndar: 'TERREO',
		})

		expect(await new DrizzleLeituraDoInteresseNoApp().ultimoAberto(cliente.id)).toBeNull()
	})
})
