import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { mensagemDaFalhaAoSalvarRegras } from './falhaAoSalvarRegras'

/**
 * Task 74, review da #178: o limite de arquivo da G05 não chega a um bucket que falta no storage, e a
 * API responde 503 com o código. Repetir não resolve: a tela diz que é configuração, não "tente de novo".
 */
describe('mensagemDaFalhaAoSalvarRegras', () => {
	it('bucket faltando: é configuração do armazenamento, nada foi alterado', () => {
		for (const codigo of ['BUCKET_DE_FOTOS_NAO_ENCONTRADO', 'BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO']) {
			const texto = mensagemDaFalhaAoSalvarRegras(new ErroDaApi(503, codigo))
			expect(texto).toContain('armazenamento de arquivos')
			expect(texto).toContain('Nada foi alterado')
			expect(texto).not.toContain('tente de novo')
		}
	})

	it('o resto: a frase de sempre, para tentar de novo', () => {
		for (const erro of [new ErroDaApi(500, 'ERRO_INESPERADO'), new TypeError('fetch failed')])
			expect(mensagemDaFalhaAoSalvarRegras(erro)).toBe(
				'Não deu para salvar agora. Nada foi alterado — tente de novo.',
			)
	})
})
