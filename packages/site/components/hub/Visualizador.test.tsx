import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ErroDaApi } from '@/lib/hub/api'
import { mensagemDoArquivo, Visualizador } from './Visualizador'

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

/**
 * Review da #249 (seção 4 da `revisar-pr`, "Instrução que o usuário não consegue seguir"): o mesmo
 * `useArquivo` serve o correspondente (C03), o Gerente (B16) e o corretor (B08 e B09). Quem anexa é o
 * corretor: "Peça ao corretor" para ele mesmo não tem saída.
 */
describe('hub · Visualizador · o PDF que não aceita a marca, por quem lê', () => {
	const erro = new ErroDaApi(409, 'DOCUMENTO_NAO_CARIMBAVEL')
	it('o corretor pede ao cliente e anexa de novo', () => {
		const texto = mensagemDoArquivo(erro, 'CORRETOR')
		expect(texto).toContain('Peça ao cliente um novo arquivo, sem senha, e anexe de novo.')
		expect(texto).not.toContain('Peça ao corretor')
	})
	it('o correspondente e o Gerente pedem ao corretor', () => {
		for (const papel of ['CORRESPONDENTE', 'GERENTE', undefined] as const)
			expect(mensagemDoArquivo(erro, papel)).toContain('Peça ao corretor um novo arquivo, sem senha.')
	})
})

/** A28: o documento saiu do alcance de quem lê (404), e abrir de novo repete o 404. */
describe('hub · Visualizador · o documento que não está mais ao alcance', () => {
	it('manda recarregar a página', () => {
		expect(mensagemDoArquivo(new ErroDaApi(404, 'DOCUMENTO_NAO_ENCONTRADO'))).toBe(
			'Este documento não está mais disponível para você. Recarregue a página.',
		)
	})
})
