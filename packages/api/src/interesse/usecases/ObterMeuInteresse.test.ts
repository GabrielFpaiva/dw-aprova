import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { MockLeituraDoInteresseNoApp } from '@interesse/repositories'
import { erroDe } from '@test/support/erro'
import { ObterMeuInteresse } from './ObterMeuInteresse'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const INTERESSE = {
	empreendimentoId: '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20',
	empreendimentoNome: 'Residencial Jardim Sul',
	bairro: 'Mangabeira',
	enviadoEm: new Date('2026-10-18T12:00:00Z'),
}

describe('ObterMeuInteresse', () => {
	it('o interesse aberto do próprio cliente', async () => {
		const leitura = new MockLeituraDoInteresseNoApp()
		leitura.definir(CLIENTE, INTERESSE)
		expect(await new ObterMeuInteresse(leitura).execute({}, { clienteId: CLIENTE })).toEqual(INTERESSE)
	})

	it('sem interesse aberto: INTERESSE_NAO_ENCONTRADO', async () => {
		expect(
			await erroDe(
				new ObterMeuInteresse(new MockLeituraDoInteresseNoApp()).execute({}, { clienteId: CLIENTE }),
			),
		).toMatchObject({ code: 'INTERESSE_NAO_ENCONTRADO' })
	})

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		expect(
			await erroDe(new ObterMeuInteresse(new MockLeituraDoInteresseNoApp()).execute({}, {})),
		).toMatchObject({
			code: 'NAO_AUTENTICADO',
		})
	})
})
