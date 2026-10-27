import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Abertura, PAGINAS_DA_ABERTURA } from './Abertura'

const html = (props: Partial<Parameters<typeof Abertura>[0]> = {}) =>
	renderToStaticMarkup(<Abertura aoComecar={() => {}} {...props} />)

/** O grupo de cada página, na ordem: `aria-hidden` diz se ela está à vista. */
const paginas = (markup: string) =>
	[...markup.matchAll(/<div[^>]*aria-roledescription="página"[^>]*>/g)].map(m => m[0])
const pontinhos = (markup: string) =>
	[...markup.matchAll(/<button[^>]*aria-label="Página \d de \d"[^>]*>/g)].map(m => m[0])

describe('01 · Abertura com o carrossel (task 113)', () => {
	it('as três páginas estão na tela, e só a atual fica exposta', () => {
		const markup = html({ paginaInicial: 1 })
		expect(PAGINAS_DA_ABERTURA).toHaveLength(3)
		for (const pagina of PAGINAS_DA_ABERTURA) expect(markup).toContain(pagina.frase)
		const grupos = paginas(markup)
		expect(grupos).toHaveLength(3)
		expect(grupos.map(g => g.includes('aria-hidden="true"'))).toEqual([true, false, true])
		expect(grupos[1]).toContain('aria-label="2 de 3"')
	})

	it('cada pontinho é um botão com o número da página, e o da atual é marcado', () => {
		const botoes = pontinhos(html({ paginaInicial: 2 }))
		expect(botoes).toHaveLength(3)
		expect(botoes.map(b => b.includes('aria-current="true"'))).toEqual([false, false, true])
		expect(botoes[0]).toContain('aria-label="Página 1 de 3"')
	})

	it('girando, o leitor de tela não anuncia cada troca; parado, anuncia', () => {
		expect(html()).toContain('aria-live="off"')
		expect(html({ girar: false })).toContain('aria-live="polite"')
	})

	it('a sessão que terminou continua com o aviso em cima do carrossel', () => {
		expect(html({ aviso: 'Sua sessão terminou.' })).toContain('Sua sessão terminou.')
	})

	it('com o endereço do Hub, mostra o link discreto para o corretor ou o correspondente', () => {
		expect(html()).not.toContain('DW Hub')
		const markup = html({ urlDoHub: 'https://x.test/dwhub/login' })
		expect(markup).toContain('href="https://x.test/dwhub/login"')
		expect(markup).toContain('Você é corretor ou correspondente e gostaria de acessar o DW Hub?')
	})
})
