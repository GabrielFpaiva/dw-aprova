import { describe, expect, it } from 'bun:test'
import type { StorageErrors } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { falhaPassageira } from './falhaDoStorage'

const doStorage = (codigo: StorageErrors, detalhes: Record<string, unknown> = {}) =>
	new BaseError<StorageErrors>(codigo, detalhes)

describe('a falha ao guardar o documento da Didit (revisão do plano, J6)', () => {
	it('passa sozinha: rede, 5xx, 408 e 429 do storage, e a Didit fora do ar', () => {
		expect(
			falhaPassageira(doStorage('FALHA_NO_ARMAZENAMENTO', { causa: new TypeError('fetch failed') })),
		).toBe(true)
		for (const status of [500, 502, 503, 408, 429])
			expect(falhaPassageira(doStorage('FALHA_NO_ARMAZENAMENTO', { status }))).toBe(true)
		expect(falhaPassageira(new BaseError('PROVA_DE_VIDA_INDISPONIVEL'))).toBe(true)
	})

	it('não passa sozinha: 4xx do storage (limite do bucket, tipo), chave inválida, bucket que não existe', () => {
		for (const status of [400, 413, 415, 409])
			expect(falhaPassageira(doStorage('FALHA_NO_ARMAZENAMENTO', { status }))).toBe(false)
		expect(falhaPassageira(doStorage('CHAVE_INVALIDA'))).toBe(false)
		expect(falhaPassageira(doStorage('ARQUIVO_NAO_ENCONTRADO'))).toBe(false)
		expect(falhaPassageira(doStorage('BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO'))).toBe(false)
	})

	it('o que não é do storage nem da Didit não é passageiro aqui: sobe como erro', () => {
		expect(falhaPassageira(new Error('boom'))).toBe(false)
		expect(falhaPassageira(new BaseError('TRANSICAO_INVALIDA'))).toBe(false)
	})
})
