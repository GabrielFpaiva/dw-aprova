import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CREDENCIAIS, WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { Depoimentos } from './Depoimentos'
import { DuvidasDaHome } from './DuvidasDaHome'
import { Fecho } from './Fecho'

describe('Depoimentos, Dúvidas da home e Fecho', () => {
	it('Depoimentos: lista rolável focável e nomeada', () => {
		const html = renderToStaticMarkup(<Depoimentos />)
		const ul = html.match(/<ul [^>]*>/)?.[0] ?? ''
		expect(ul).toContain('class="lp-depoimentos"')
		expect(ul).toContain('tabindex="0"')
		expect(ul).toMatch(/aria-label="[^"]+"/)
		expect(html.match(/<blockquote/g)?.length).toBe(HOME.depoimentos.itens.length)
	})

	it('Dúvidas leva a /duvidas, esconde a seta e mostra as quatro perguntas', () => {
		const html = renderToStaticMarkup(<DuvidasDaHome />)
		expect(html).toContain('href="/duvidas"')
		expect(html).toContain('<span aria-hidden="true">→</span>')
		expect(html).not.toMatch(/→(?!<\/span>)/)
		expect(html.match(/<h3>/g)?.length).toBe(4)
	})

	it('Fecho chama o WhatsApp e mostra as credenciais', () => {
		const html = renderToStaticMarkup(<Fecho />)
		expect(html).toContain(`href="${WHATSAPP}"`)
		for (const c of CREDENCIAIS) expect(html).toContain(c.termo)
	})

	it('Fecho tem o link discreto para o Hub', () => {
		const html = renderToStaticMarkup(<Fecho />)
		expect(html).toContain('href="/dwhub"')
		expect(html).toContain('class="lp-fecho-hub"')
	})

	it('Fecho mostra o CRECI real da DW: CRECI-PB 2067-J', () => {
		const html = renderToStaticMarkup(<Fecho />)
		expect(html).toContain('CRECI-PB 2067-J')
	})
})
