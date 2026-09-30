import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { ehFotoPublica, galeriaKey } from '@estoque/objects'
import { RegraOperacional } from '@regra/entities'
import { RegrasOperacionais } from '@regra/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockFotoStorage } from '@shared/storage/MockFotoStorage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { IniciarEnvioDaGaleria, IniciarEnvioDaGaleriaInputSchema } from './index'

const gerente = {
	usuario: { id: '11111111-1111-4111-8111-111111111111', email: 'gerente@dw.com', papel: Papel.GERENTE },
}

/** A regra só existe no Postgres; aqui ela devolve o limite que o teste pede, sem banco. */
function regrasCom(limiteDeArquivoMb: number): RegrasOperacionais {
	const regra = RegraOperacional.restaurar({
		prazos: RegraOperacional.padrao().prazos,
		limiteDeArquivoMb,
		comissaoPercentual: null,
		atualizadaEm: null,
		atualizadaPor: null,
	})
	return new (class extends RegrasOperacionais {
		prazos = async () => regra.prazos
		buscar = async () => ({ regra, atualizadaPorNome: null })
		salvar = async () => true
	})()
}

const novo = (limiteMb = 10) => new IniciarEnvioDaGaleria(new MockFotoStorage(), regrasCom(limiteMb))

describe('IniciarEnvioDaGaleria', () => {
	it('recusa a imagem acima do limite de arquivo vigente, que o bucket também recusaria', async () => {
		const acima = { contentType: 'image/png', tamanhoBytes: 2 * 1024 * 1024 + 1 }
		const { error } = await tryCatchAsync(() => novo(2).execute(acima, gerente))
		expect((error as BaseError).code).toBe('ARQUIVO_ACIMA_DO_LIMITE')
		expect((error as BaseError).publicDetails).toEqual({ limiteMb: '2' })
		const noLimite = await novo(2).execute({ ...acima, tamanhoBytes: 2 * 1024 * 1024 }, gerente)
		expect(noLimite.chave).toStartWith('fotos/')
	})

	it('devolve uma chave do bucket público que a galeria aceita e a URL assinada do envio', async () => {
		const envio = await novo().execute({ contentType: 'image/png', tamanhoBytes: 1024 }, gerente)
		expect(galeriaKey.safeParse(envio.chave).success).toBe(true)
		// uuid aleatório: o bucket é público e nunca listado, então o nome é o que protege a foto
		// do empreendimento ainda não publicado (task 74)
		expect(envio.chave).toMatch(/^fotos\/[0-9a-f-]{36}\.png$/)
		expect(ehFotoPublica(envio.chave)).toBe(true)
		expect(envio.uploadUrl).toContain(`/empreendimentos/${envio.chave}`)
		expect(envio.expiresAt).toBeInstanceOf(Date)
	})

	it('a extensão segue o tipo, e cada pedido gera uma chave nova', async () => {
		const usecase = novo()
		const a = await usecase.execute({ contentType: 'image/jpeg', tamanhoBytes: 1 }, gerente)
		const b = await usecase.execute({ contentType: 'image/jpeg', tamanhoBytes: 1 }, gerente)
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

	it('só o Gerente pede envio de imagem da galeria', async () => {
		for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.CLIENTE]) {
			const { error } = await tryCatchAsync(() =>
				novo().execute(
					{ contentType: 'image/png', tamanhoBytes: 1 },
					{ usuario: { ...gerente.usuario, papel } },
				),
			)
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})
})
