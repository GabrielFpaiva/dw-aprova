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
/**
 * A 2ª linha é a última coisa da célula do nome (`<span celula>…<span segunda-linha>…</span></span>`): acaba onde só
 * falta o `</span>` da célula. Cada parte vem num `<span data-parte="">` (125-BC-fix4).
 */
const segundaLinhaDe = (celula: string) =>
	/<span data-slot="segunda-linha">(.*?)<\/span>(?=<\/span>$|$)/.exec(celula)?.[1] ?? ''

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

/**
 * 125-BC-fix4: a 2ª linha quebra entre as partes e o "·" fica no fim da parte de antes: a B04 a 390 px abria uma linha
 * com "· corresp. …". O `nowrap` da parte é do CSS (`[data-parte]`).
 */
describe('hub · B04 · a 2ª linha do nome quebra entre as partes', () => {
	const args = Padrao.args as ComponentProps<typeof ClientesDoCorretor>

	it('cada parte vai inteira, e o "·" fica no fim da parte de antes', () => {
		const linhas = linhasDaTabela(renderToStaticMarkup(<ClientesDoCorretor {...args} />))
		const linha = linhas.find(l => textoDe(celulaDoNome(l)).startsWith('Ana Paula Santos')) ?? ''
		const segunda = segundaLinhaDe(celulaDoNome(linha)).replace(/<!-- -->/g, '')
		const partes = [...segunda.matchAll(/<span data-parte="">(.*?)<\/span>(?= <span data-parte="">|$)/g)].map(
			([, parte]) => textoDe(parte as string),
		)
		expect(partes).toEqual([
			'Reserva do Vale · T2 · 704 ·',
			'WhatsApp ·',
			'CPF •••.482.•••-•• ·',
			'corresp. Rodrigo Caldas',
		])
		// nada solto entre as partes além do espaço: o "·" não fica onde uma quebra de linha o abriria
		expect(segunda.replace(/<span data-parte="">.*?<\/span>/g, '').replace(/ /g, '')).toBe('')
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
