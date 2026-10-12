import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Visualizador } from './Visualizador'

const PDF = { estado: 'pronto', url: 'blob:http://localhost/arquivo-original', como: 'pdf' } as const

/**
 * O PDF no celular (anexo B de 29/09, item 65): abaixo de 900 px o `iframe` sai e fica um aviso no lugar.
 * Desde a task 34 o PDF chega da API já carimbado com a marca da abertura: o link para outra aba deixou de
 * ser risco, e vale para todos, o correspondente inclusive (que também tem o download).
 */
describe('hub · Visualizador · PDF no celular', () => {
	it('quem tem o download também abre o PDF em outra aba, ao lado do "Baixar para enviar ao banco"', () => {
		const html = renderToStaticMarkup(
			<Visualizador nomeArquivo="contracheque.pdf" arquivo={PDF} baixar={{}} />,
		)
		expect(html).toContain(`href="${PDF.url}"`)
		expect(html).toContain('Abrir o PDF em outra aba')
		expect(html).toContain('Baixar para enviar ao banco')
	})

	it('sem o download, o link abre o PDF em outra aba', () => {
		const html = renderToStaticMarkup(<Visualizador nomeArquivo="contracheque.pdf" arquivo={PDF} />)
		expect(html).toContain(`href="${PDF.url}"`)
		expect(html).toContain('Abrir o PDF em outra aba')
	})
})

/** Task 34: o rodapé diz o que a API faz com o arquivo. */
describe('hub · Visualizador · o rodapé da marca', () => {
	const IMAGEM = { estado: 'pronto', url: 'blob:http://localhost/foto', como: 'imagem' } as const
	const rodape = (html: string) => html.match(/dwhub-visualizador-marca[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ''
	it('o PDF de quem só lê avisa que abre com o nome no rodapé', () => {
		expect(rodape(renderToStaticMarkup(<Visualizador nomeArquivo="rg.pdf" arquivo={PDF} />))).toContain(
			'O PDF abre com o seu nome no rodapé · toda abertura vai para a auditoria',
		)
	})
	it('a imagem segue sem marca, com o aviso de sempre', () => {
		const texto = rodape(renderToStaticMarkup(<Visualizador nomeArquivo="rg.jpg" arquivo={IMAGEM} />))
		expect(texto).toContain('Toda abertura vai para a auditoria')
		expect(texto).not.toContain('rodapé')
	})
	it('quem baixa segue com o texto da marca d’água', () => {
		expect(
			rodape(renderToStaticMarkup(<Visualizador nomeArquivo="rg.pdf" arquivo={PDF} baixar={{}} />)),
		).toMatch(/Marca d(&#x27;|')água com seu nome no arquivo/)
	})
})
