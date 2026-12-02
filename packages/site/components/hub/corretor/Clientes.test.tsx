import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/clientes' })
const { Padrao } = await import('./Clientes.stories')
const { ClientesDoCorretor } = await import('./Clientes')

/** O texto de um trecho de HTML: sem os marcadores que o React põe entre dois textos, e sem as tags. */
const textoDe = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]*>/g, '')
const linhasDaTabela = (html: string) => html.split('<tr class="dwhub-tabela-linha"').slice(1)
const cabecalhosDaTabela = (html: string) => [...html.matchAll(/<th(?:\s[^>]*)?>(.*?)<\/th>/g)].map(m => m[1])
/** O HTML da célula do nome (`data-papel="titulo"`) da linha. */
const celulaDoNome = (linha: string) => /<td[^>]*data-papel="titulo"[^>]*>(.*?)<\/td>/.exec(linha)?.[1] ?? ''
const segundaLinhaDe = (celula: string) =>
	/<span data-slot="segunda-linha">(.*?)<\/span>/.exec(celula)?.[1] ?? ''

/** Task 125-B5 (D-7, C-13): a linha com hierarquia da B04: o CPF mascarado vai à 2ª linha do nome. */
describe('hub · B04 · a linha com hierarquia', () => {
	const args = Padrao.args as ComponentProps<typeof ClientesDoCorretor>

	it('sem coluna CPF', () => {
		const html = renderToStaticMarkup(<ClientesDoCorretor {...args} />)
		expect(cabecalhosDaTabela(html)).toEqual(['CLIENTE', 'ETAPA', 'ATUALIZADO'])
		for (const papel of ['titulo', 'estado', 'numero']) {
			expect(html).toMatch(new RegExp(`<th[^>]*data-papel="${papel}"`))
		}
	})

	it('o CPF mascarado na segunda linha', () => {
		const html = renderToStaticMarkup(<ClientesDoCorretor {...args} />)
		const linhas = linhasDaTabela(html)
		expect(linhas).toHaveLength(args.clientes.length)
		for (const cliente of args.clientes) {
			const linha = linhas.find(l => textoDe(celulaDoNome(l)).startsWith(cliente.nome))
			expect(textoDe(segundaLinhaDe(celulaDoNome(linha ?? '')))).toContain(`CPF ${cliente.cpf}`)
			// uma vez só: o CPF não ficou também numa coluna
			expect(html.split(cliente.cpf)).toHaveLength(2)
		}
	})

	it('a segunda linha leva a unidade, o WhatsApp, o CPF e o correspondente, e deixa de fora o que a linha não tem', () => {
		const linhas = linhasDaTabela(renderToStaticMarkup(<ClientesDoCorretor {...args} />))
		const segundaDe = (nome: string) =>
			textoDe(segundaLinhaDe(celulaDoNome(linhas.find(l => textoDe(celulaDoNome(l)).startsWith(nome)) ?? '')))
		expect(segundaDe('Ana Paula Santos')).toBe(
			'Reserva do Vale · T2 · 704 · WhatsApp · CPF •••.482.•••-•• · corresp. Rodrigo Caldas',
		)
		// sem telefone: nem "WhatsApp" nem travessão; sem unidade e sem correspondente: só o que a linha tem
		expect(segundaDe('Vanessa Cordeiro')).toBe(
			'Reserva do Vale · T3 · 802 · CPF •••.201.•••-•• · corresp. Luiz Tavares',
		)
		expect(segundaDe('Priscila Andrade')).toBe('WhatsApp · CPF •••.390.•••-••')
	})
})

describe('hub · B04 meus clientes', () => {
	/** WCAG 2.4.4: o leitor de tela lista os links sem a linha; um "WhatsApp" por cliente não diz de quem é. */
	it('o WhatsApp de cada linha leva o nome do cliente', () => {
		const html = renderToStaticMarkup(
			<ClientesDoCorretor {...(Padrao.args as ComponentProps<typeof ClientesDoCorretor>)} />,
		)
		expect(html).toContain('aria-label="WhatsApp de Ana Paula Santos"')
		expect(html).toContain('aria-label="WhatsApp de Carlos Henrique Lima"')
	})
})
