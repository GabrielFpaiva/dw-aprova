import { describe, expect, it } from 'bun:test'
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
		expect(leitor.ler(await gerarPdfDaSimulacao({ textoNaSegundaPagina: true }))).rejects.toThrow(
			'PDF_NAO_RECONHECIDO',
		))
	it('sem o título do simulador, não reconhece', async () =>
		expect(leitor.ler(await gerarPdfDaSimulacao({ semTitulo: true }))).rejects.toThrow('PDF_NAO_RECONHECIDO'))
	it('bytes que não são PDF não derrubam a API: não reconhece', async () =>
		expect(leitor.ler(new TextEncoder().encode('%PDF-1.7 isto não é um pdf'))).rejects.toThrow(
			'PDF_NAO_RECONHECIDO',
		))
})
