import { describe, expect, it } from 'bun:test'
import type { StorageErrors } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { arquivoRecusadoPeloStorage, falhaDeConfiguracao, resumoDaFalha } from './falhaDoStorage'

const doStorage = (codigo: StorageErrors, detalhes: Record<string, unknown> = {}) =>
	new BaseError<StorageErrors>(codigo, detalhes)

/**
 * A falha ao guardar o documento do celular (revisão do plano, J6, estreitado pelo coordenador na revisão da #292): só a
 * recusa do próprio arquivo fecha a identidade como `DOCUMENTO_NAO_CONFIRMADO`. O resto é da DW (rede, configuração):
 * o erro sobe e nada muda.
 */
describe('a falha ao guardar o documento do celular', () => {
	it('a recusa do arquivo: tamanho ou tipo, pelo status ou pelo corpo do storage', () => {
		for (const detalhes of [
			{ status: 413 },
			{ status: 415 },
			{ status: 400, statusDoStorage: '413' },
			{ status: 400, statusDoStorage: '415' },
			{ status: 400, codigoDoStorage: 'EntityTooLarge' },
			{ status: 400, codigoDoStorage: 'InvalidMimeType' },
		]) {
			const erro = doStorage('FALHA_NO_ARMAZENAMENTO', detalhes)
			expect({ detalhes, recusado: arquivoRecusadoPeloStorage(erro) }).toEqual({ detalhes, recusado: true })
		}
	})

	it('a configuração da DW (credencial, bucket, chave): não é recusa do arquivo, e tem alarme', () => {
		for (const erro of [
			doStorage('FALHA_NO_ARMAZENAMENTO', { status: 401 }),
			doStorage('FALHA_NO_ARMAZENAMENTO', { status: 403 }),
			doStorage('FALHA_NO_ARMAZENAMENTO', { status: 400, statusDoStorage: '403' }),
			doStorage('ARQUIVO_NAO_ENCONTRADO', { path: 'documento/x' }),
			doStorage('BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO'),
			doStorage('CHAVE_INVALIDA', { path: 'x' }),
		]) {
			expect({ codigo: erro.code, recusado: arquivoRecusadoPeloStorage(erro) }).toEqual({
				codigo: erro.code,
				recusado: false,
			})
			expect(falhaDeConfiguracao(erro)).toBe(true)
		}
	})

	it('rede, 5xx, 408, 429 e o 4xx que não se reconhece: nem recusa do arquivo nem alarme de configuração', () => {
		for (const detalhes of [
			{ causa: 'fetch failed' },
			{ status: 500 },
			{ status: 503 },
			{ status: 408 },
			{ status: 429 },
			{ status: 409 },
		]) {
			const erro = doStorage('FALHA_NO_ARMAZENAMENTO', detalhes)
			expect({
				detalhes,
				recusado: arquivoRecusadoPeloStorage(erro),
				configuracao: falhaDeConfiguracao(erro),
			}).toEqual({ detalhes, recusado: false, configuracao: false })
		}
	})

	it('o que não é do storage não é recusa nem configuração', () => {
		expect(falhaDeConfiguracao(new Error('boom'))).toBe(false)
		expect(falhaDeConfiguracao(new BaseError('TRANSICAO_INVALIDA'))).toBe(false)
		expect(arquivoRecusadoPeloStorage(new Error('413'))).toBe(false)
	})

	it('o resumo para o log: o código e o status, nada do caminho nem da mensagem', () => {
		expect(
			resumoDaFalha(doStorage('FALHA_NO_ARMAZENAMENTO', { path: 'documento/x', status: 403, message: 'm' })),
		).toBe('FALHA_NO_ARMAZENAMENTO, status 403')
		expect(resumoDaFalha(doStorage('BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO'))).toBe(
			'BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO',
		)
		expect(resumoDaFalha(new Error('x'))).toBe('Error')
	})
})
