import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDoDocumentoPersonalizado } from './DialogoDoDocumentoPersonalizado'

const base = { subtitulo: 'Ana Paula Santos', limiteDeArquivoMb: 10 }
const botao = (html: string, rotulo: string) =>
	html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${rotulo}`))?.[0] ?? ''

/** Task 89: o documento fora da lista, pedido sem arquivo ou anexado com ele. */
describe('hub · diálogo do documento personalizado', () => {
	it('sem arquivo, pede: o botão é "Pedir documento"', () => {
		const html = renderToStaticMarkup(
			<DialogoDoDocumentoPersonalizado {...base} nome="Declaração" descricao="Assinada" arquivo={null} />,
		)

		expect(html).toContain('Nome do documento')
		expect(html).toContain('O que o cliente precisa mandar')
		expect(botao(html, 'Pedir documento')).not.toContain('disabled')
	})

	it('com arquivo, anexa', () => {
		const html = renderToStaticMarkup(
			<DialogoDoDocumentoPersonalizado
				{...base}
				nome="Declaração"
				descricao="Assinada"
				arquivo="declaracao.pdf"
			/>,
		)

		expect(html).toContain('declaracao.pdf')
		expect(botao(html, 'Anexar documento')).not.toContain('disabled')
	})

	it('sem nome ou sem descrição, o botão desliga', () => {
		const semNome = renderToStaticMarkup(
			<DialogoDoDocumentoPersonalizado {...base} nome="  " descricao="Assinada" arquivo={null} />,
		)
		const semDescricao = renderToStaticMarkup(
			<DialogoDoDocumentoPersonalizado {...base} nome="Declaração" descricao="" arquivo={null} />,
		)

		expect(botao(semNome, 'Pedir documento')).toContain('disabled')
		expect(botao(semDescricao, 'Pedir documento')).toContain('disabled')
	})

	/**
	 * Review da #222: a vaga aberta numa tentativa que falhou no envio não muda mais de nome (a API não
	 * edita), então o nome e a descrição travam, e o diálogo diz que só falta o arquivo.
	 */
	it('com a vaga já aberta, nome e descrição travam e falta só o arquivo', () => {
		const html = renderToStaticMarkup(
			<DialogoDoDocumentoPersonalizado
				{...base}
				nome="Declaração"
				descricao="Assinada"
				arquivo="declaracao.pdf"
				vagaAberta
			/>,
		)

		expect(html.match(/<input[^>]*value="Declaração"[^>]*>/)?.[0]).toContain('readOnly')
		expect(html.match(/<textarea[^>]*>/)?.[0]).toContain('readOnly')
		expect(html).toContain('falta só o arquivo')
	})

	it('mostra a recusa da API', () => {
		const html = renderToStaticMarkup(
			<DialogoDoDocumentoPersonalizado
				{...base}
				nome="D"
				descricao="d"
				arquivo={null}
				erro="Atualize a página."
			/>,
		)
		expect(html).toContain('role="alert"')
		expect(html).toContain('Atualize a página.')
	})
})
