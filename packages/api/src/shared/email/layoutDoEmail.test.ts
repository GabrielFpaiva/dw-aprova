import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { LOGO_DO_EMAIL, layoutDoEmail, urlDoApp } from './layoutDoEmail'

const CRU = `<b>x</b>"'&`
const ESCAPADO = '&lt;b&gt;x&lt;/b&gt;&quot;&#39;&amp;'

describe('layoutDoEmail', () => {
	it('monta o HTML de tabela com estilo inline, até 600 px, a logo absoluta, as cores da DW e o rodapé com o CRECI', () => {
		const { html } = layoutDoEmail({ titulo: 'Seu acesso', paragrafos: ['Olá, Ana.'] })

		expect(html).toContain('<table')
		// o Outlook do Windows ignora o max-width: a largura vem também do atributo
		expect(html).toMatch(/<table[^>]* width="600"[^>]* style="width:100%;max-width:600px/)
		// com `www`: sem ele o site responde 308, e cliente de e-mail que não segue o redirecionamento perde a logo
		expect(LOGO_DO_EMAIL).toBe('https://www.dwimoveisjp.com.br/brand/dw-imoveis-horizontal-branco.png')
		expect(html).toContain(`<img src="${LOGO_DO_EMAIL}"`)
		expect(html).toContain('alt="DW Imóveis"')
		// com a imagem bloqueada, o alt aparece em branco sobre o navy, e não em preto
		expect(html).toMatch(/<img [^>]*style="[^"]*color:#ffffff;font-family:Arial[^"]*"/)
		// o Outlook do Windows ignora o fundo no style: o cartão e o cabeçalho levam também o bgcolor, como o botão
		expect(html).toMatch(/<table[^>]* width="600"[^>]* bgcolor="#ffffff" style="[^"]*background:#ffffff/)
		expect(html).toMatch(/<td bgcolor="#12284c" style="[^"]*background:#12284c[^"]*">\n<img /)
		expect(html).toMatch(
			/^<table role="presentation" width="100%"[^>]* bgcolor="#f4f1ec" style="background:#f4f1ec"/,
		)
		for (const cor of ['#1e9e5a', '#12284c', '#f4f1ec', '#14213a']) expect(html).toContain(cor)
		expect(html).toContain('DW Imóveis · CRECI-PB 2067-J')
		expect(html).toContain('Seu acesso')
		expect(html).toContain('Olá, Ana.')
	})

	it('põe a ação como botão (link), a lista como lista e os links como links', () => {
		const { html } = layoutDoEmail({
			titulo: 't',
			paragrafos: ['p'],
			lista: ['Primeiro', 'Segundo'],
			acao: { texto: 'Abrir no DW Hub', url: 'https://dw.com/dwhub' },
			links: [
				{ texto: 'Baixar o PDF', url: 'https://dw.com/a.pdf' },
				{ texto: 'Baixar o ZIP', url: 'http://dw.com/a.zip' },
			],
		})

		expect(html).toMatch(/<a href="https:\/\/dw\.com\/dwhub"[^>]*>Abrir no DW Hub<\/a>/)
		// o Outlook do Windows ignora padding e fundo num <a> inline: o botão é uma célula de tabela
		expect(html).toMatch(
			/<table role="presentation"[^>]*><tr><td bgcolor="#1e9e5a" style="[^"]*border-radius:8px;padding:14px 24px[^"]*"><a href="https:\/\/dw\.com\/dwhub"/,
		)
		expect(html).toMatch(/<ul[^>]*>[\s\S]*<li[^>]*>Primeiro<\/li>[\s\S]*<li[^>]*>Segundo<\/li>[\s\S]*<\/ul>/)
		expect(html).toMatch(/<a href="https:\/\/dw\.com\/a\.pdf"[^>]*>Baixar o PDF<\/a>/)
		expect(html).toMatch(/<a href="http:\/\/dw\.com\/a\.zip"[^>]*>Baixar o ZIP<\/a>/)
	})

	it('escapa o título, o parágrafo, o item, o texto do botão e o dos links', () => {
		const { html } = layoutDoEmail({
			titulo: CRU,
			paragrafos: [CRU],
			lista: [CRU],
			acao: { texto: CRU, url: 'https://dw.com' },
			links: [{ texto: CRU, url: 'https://dw.com/l' }],
			codigo: CRU,
		})

		expect(html).not.toContain('<b>x</b>')
		expect(html).not.toContain(`"'&<`)
		expect(html.split(ESCAPADO)).toHaveLength(7)
	})

	it('escapa a URL dentro do href', () => {
		const { html } = layoutDoEmail({
			titulo: 't',
			paragrafos: [],
			acao: { texto: 'Abrir', url: 'https://dw.com/?a=1&b="2"' },
			links: [{ texto: 'L', url: 'https://dw.com/?c=3&d=4' }],
		})

		expect(html).toContain('href="https://dw.com/?a=1&amp;b=&quot;2&quot;"')
		expect(html).toContain('href="https://dw.com/?c=3&amp;d=4"')
	})

	it('sem http(s) não há botão nem link: javascript: não vira href', () => {
		for (const url of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', '/dwhub']) {
			const { html, texto } = layoutDoEmail({
				titulo: 't',
				paragrafos: ['p'],
				acao: { texto: 'Abrir', url },
				links: [{ texto: 'Baixar', url }],
			})

			expect(html).not.toContain('<a ')
			expect(html.toLowerCase()).not.toContain('javascript:')
			expect(html).not.toContain('Abrir')
			expect(html).not.toContain('Baixar')
			expect(texto.toLowerCase()).not.toContain('javascript:')
		}
	})

	it('aceita o esquema http(s) em maiúsculas', () => {
		const { html } = layoutDoEmail({
			titulo: 't',
			paragrafos: [],
			acao: { texto: 'Abrir', url: 'HTTPS://dw.com' },
		})

		expect(html).toContain('href="HTTPS://dw.com"')
	})

	it('devolve o texto puro com o mesmo conteúdo, sem tag e com cada URL por extenso', () => {
		const { texto } = layoutDoEmail({
			titulo: `Ana & "Bia" d'Ávila`,
			paragrafos: ['Primeiro parágrafo.', 'Segundo parágrafo.'],
			lista: ['Item um', 'Item dois'],
			acao: { texto: 'Abrir no DW Hub', url: 'https://dw.com/?a=1&b=2' },
			links: [{ texto: 'Baixar o PDF', url: 'https://dw.com/a.pdf?x=1&y=2' }],
			codigo: '123456',
		})

		expect(texto).not.toMatch(/<[a-z/][^>]*>/i)
		expect(texto).not.toContain('&amp;')
		expect(texto).toContain(`Ana & "Bia" d'Ávila`)
		expect(texto).toContain('Primeiro parágrafo.')
		expect(texto).toContain('Segundo parágrafo.')
		expect(texto).toContain('Item um')
		expect(texto).toContain('Item dois')
		expect(texto).toContain('Abrir no DW Hub: https://dw.com/?a=1&b=2')
		expect(texto).toContain('Baixar o PDF: https://dw.com/a.pdf?x=1&y=2')
		expect(texto).toContain('123456')
		expect(texto).toContain('DW Imóveis · CRECI-PB 2067-J')
	})

	it('com código, o HTML tem uma sequência de 6 dígitos só, a do código, em letra grande', () => {
		const { html } = layoutDoEmail({
			titulo: 'Seu código de acesso',
			paragrafos: ['Use o código abaixo para entrar.'],
			codigo: '048213',
		})

		expect(/(\d{6})/.exec(html)?.[1]).toBe('048213')
		expect(html.match(/\d{6}/g)).toHaveLength(1)
		expect(html).toMatch(/font-size:3\dpx[^"]*"[^>]*>048213</)
		// o fundo bege do código numa célula com bgcolor: o Outlook do Windows ignora o fundo de um <p>
		expect(html).toMatch(
			/<td bgcolor="#f4f1ec" style="[^"]*background:#f4f1ec[^"]*font-size:32px[^"]*">048213<\/td>/,
		)
		expect(html).not.toMatch(/<p [^>]*background/)
	})

	it('sem código, o HTML não tem sequência de 6 dígitos', () => {
		const { html } = layoutDoEmail({
			titulo: 't',
			paragrafos: ['p'],
			lista: ['i'],
			acao: { texto: 'a', url: 'https://dw.com' },
			links: [{ texto: 'l', url: 'https://dw.com/l' }],
		})

		expect(html.match(/\d{6}/g)).toBeNull()
	})
})

describe('urlDoApp', () => {
	let anterior: string | undefined

	beforeEach(() => {
		anterior = process.env.APP_URL
	})

	afterEach(() => {
		// `process.env.X = undefined` gravaria a string "undefined": o que não existia volta a não existir.
		if (anterior === undefined) delete process.env.APP_URL
		else process.env.APP_URL = anterior
	})

	it('sem APP_URL, devolve o endereço padrão do app', () => {
		delete process.env.APP_URL

		expect(urlDoApp()).toBe('https://dw-aprova-app.vercel.app')
	})

	it('APP_URL vazia ou só com espaço vale como ausente: o endereço padrão', () => {
		process.env.APP_URL = ''
		expect(urlDoApp()).toBe('https://dw-aprova-app.vercel.app')

		process.env.APP_URL = '   '
		expect(urlDoApp()).toBe('https://dw-aprova-app.vercel.app')
	})

	it('com APP_URL, devolve a URL', () => {
		process.env.APP_URL = 'https://app.dwimoveisjp.com.br'

		expect(urlDoApp()).toBe('https://app.dwimoveisjp.com.br')
	})

	it('APP_URL sem http(s) é configuração errada: null, sem botão (não cai no padrão)', () => {
		for (const valor of ['app.dwimoveisjp.com.br', 'javascript:alert(1)', '//app.dwimoveisjp.com.br']) {
			process.env.APP_URL = valor
			expect(urlDoApp()).toBeNull()
		}
	})
})
