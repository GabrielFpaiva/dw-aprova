import { describe, expect, it } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { gerarPdfDaSimulacao, VALORES_DO_FIXTURE } from '@test/support/pdfDaSimulacao'
import { UnpdfLeitorDeSimulacaoCaixa } from './index'

describe('leitor do PDF da Caixa · unpdf, de ponta a ponta', () => {
	const leitor = new UnpdfLeitorDeSimulacaoCaixa()
	it('lê o PDF sintético inteiro, com a página 2 em branco', async () => {
		const { campos, naoEncontrados } = await leitor.ler(await gerarPdfDaSimulacao())
		expect(naoEncontrados).toEqual([])
		expect(campos).toEqual(VALORES_DO_FIXTURE)
	})
	it('texto na página 2 não é o simulador', async () =>
		expect(
			(await erroDe(leitor.ler(await gerarPdfDaSimulacao({ textoNaSegundaPagina: true })))).message,
		).toContain('PDF_NAO_RECONHECIDO'))
	it('sem o título do simulador, não reconhece', async () =>
		expect(await erroDe(leitor.ler(await gerarPdfDaSimulacao({ semTitulo: true })))).toMatchObject({
			code: 'PDF_NAO_RECONHECIDO',
		}))
	it('bytes que não são PDF não derrubam a API: não reconhece', async () =>
		expect(await erroDe(leitor.ler(new TextEncoder().encode('%PDF-1.7 isto não é um pdf')))).toMatchObject({
			code: 'PDF_NAO_RECONHECIDO',
		}))
})
