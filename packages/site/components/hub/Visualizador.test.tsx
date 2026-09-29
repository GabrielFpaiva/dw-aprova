import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Visualizador } from './Visualizador'

const PDF = { estado: 'pronto', url: 'blob:http://localhost/arquivo-original', como: 'pdf' } as const

/**
 * O PDF no celular (anexo B de 29/09, item 65): abaixo de 900 px o `iframe` sai e fica um aviso no
 * lugar. O arquivo do visualizador é o original, sem carimbo; aberto numa aba, o leitor do navegador
 * baixa e imprime sem passar pela auditoria (lista do `revisar-pr`, seção 7).
 */
describe('hub · Visualizador · PDF no celular', () => {
	it('quem tem o download carimbado é mandado a ele, e o arquivo original não vira link', () => {
		const html = renderToStaticMarkup(
			<Visualizador nomeArquivo="contracheque.pdf" arquivo={PDF} baixar={{}} />,
		)
		expect(html).not.toContain(`href="${PDF.url}"`)
		expect(html).toContain('Baixar para enviar ao banco')
		expect(html).toMatch(/dwhub-visualizador-pdf-celular[^>]*>[\s\S]*Use “Baixar para enviar ao banco”/)
	})

	it('sem o download carimbado, o link abre o PDF em outra aba', () => {
		const html = renderToStaticMarkup(<Visualizador nomeArquivo="contracheque.pdf" arquivo={PDF} />)
		expect(html).toContain(`href="${PDF.url}"`)
		expect(html).toContain('Abrir o PDF em outra aba')
	})
})
