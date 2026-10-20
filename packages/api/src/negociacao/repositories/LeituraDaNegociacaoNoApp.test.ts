import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import {
	CORRETOR_ID,
	DADOS_DE_CORRETOR,
	semearCliente,
	semearCorretores,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { DrizzleLeituraDaNegociacaoNoApp } from './DrizzleLeituraDaNegociacaoNoApp'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'

describe('DrizzleLeituraDaNegociacaoNoApp', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE)
	})

	it('o nome e o WhatsApp do corretor da negociação, e o updated_at', async () => {
		await db.update(usuario).set(DADOS_DE_CORRETOR).where(eq(usuario.id, CORRETOR_ID))
		const id = await semearNegociacao(UNIDADE)
		const detalhes = await new DrizzleLeituraDaNegociacaoNoApp().detalhes(id)
		expect(detalhes).toMatchObject({
			corretorNome: 'Corretor de Teste',
			corretorWhatsapp: DADOS_DE_CORRETOR.whatsapp,
		})
		expect(detalhes?.atualizadaEm).toBeInstanceOf(Date)
	})

	it('o corretor sem WhatsApp cadastrado: nulo', async () => {
		const id = await semearNegociacao(UNIDADE)
		expect((await new DrizzleLeituraDaNegociacaoNoApp().detalhes(id))?.corretorWhatsapp).toBeNull()
	})

	it('negociação que não existe: nulo', async () => {
		expect(
			await new DrizzleLeituraDaNegociacaoNoApp().detalhes('8d4f2a61-3c7e-4b95-8a02-000000000000'),
		).toBeNull()
	})
})
