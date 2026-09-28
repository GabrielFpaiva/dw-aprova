import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { galeriaKey } from '@estoque/objects'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage/MockDocumentoStorage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { IniciarEnvioDaGaleria, IniciarEnvioDaGaleriaInputSchema } from './index'

const dono = {
	usuario: { id: '11111111-1111-4111-8111-111111111111', email: 'dono@dw.com', papel: Papel.DONO },
}

describe('IniciarEnvioDaGaleria', () => {
	it('devolve uma chave que a galeria aceita e a URL assinada dela', async () => {
		const envio = await new IniciarEnvioDaGaleria(new MockDocumentoStorage()).execute(
			{ contentType: 'image/png', tamanhoBytes: 1024 },
			dono,
		)
		expect(galeriaKey.safeParse(envio.chave).success).toBe(true)
		expect(envio.chave).toMatch(/^galeria\/[0-9a-f-]{36}\.png$/)
		expect(envio.uploadUrl).toContain(envio.chave)
		expect(envio.expiresAt).toBeInstanceOf(Date)
	})

	it('a extensão segue o tipo, e cada pedido gera uma chave nova', async () => {
		const usecase = new IniciarEnvioDaGaleria(new MockDocumentoStorage())
		const a = await usecase.execute({ contentType: 'image/jpeg', tamanhoBytes: 1 }, dono)
		const b = await usecase.execute({ contentType: 'image/jpeg', tamanhoBytes: 1 }, dono)
		expect(a.chave).toEndWith('.jpg')
		expect(a.chave).not.toBe(b.chave)
	})

	it('recusa o que o bucket recusaria: tipo fora da lista e arquivo vazio', () => {
		expect(
			IniciarEnvioDaGaleriaInputSchema.safeParse({ contentType: 'image/webp', tamanhoBytes: 1 }).success,
		).toBe(false)
		expect(
			IniciarEnvioDaGaleriaInputSchema.safeParse({ contentType: 'application/pdf', tamanhoBytes: 1 }).success,
		).toBe(false)
		expect(
			IniciarEnvioDaGaleriaInputSchema.safeParse({ contentType: 'image/png', tamanhoBytes: 0 }).success,
		).toBe(false)
	})

	it('só o Dono pede envio de imagem da galeria', async () => {
		for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.CLIENTE]) {
			const { error } = await tryCatchAsync(() =>
				new IniciarEnvioDaGaleria(new MockDocumentoStorage()).execute(
					{ contentType: 'image/png', tamanhoBytes: 1 },
					{ usuario: { ...dono.usuario, papel } },
				),
			)
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})
})
