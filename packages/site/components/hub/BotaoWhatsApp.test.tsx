import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { BotaoWhatsApp } from './BotaoWhatsApp'

/** Task 92 (reunião de 08/10): o contato rápido em toda tela, com o ícone oficial do WhatsApp. */
describe('hub · BotaoWhatsApp', () => {
	it('usa o logo oficial, na cor oficial, e não o balão genérico', () => {
		for (const forma of ['botao', 'link'] as const) {
			const html = renderToStaticMarkup(<BotaoWhatsApp telefone="83999124477" forma={forma} />)

			expect(html).toContain('data-icone="whatsapp"')
			expect(html).toContain('#25D366')
			expect(html).not.toContain('lucide-message-circle')
			expect(html).toContain('href="https://wa.me/5583999124477"')
		}
	})

	it('diz de quem é o WhatsApp para o leitor de tela', () => {
		const html = renderToStaticMarkup(<BotaoWhatsApp telefone="83999124477" forma="link" de="Ana Paula" />)

		expect(html).toContain('aria-label="WhatsApp de Ana Paula"')
	})

	it('o texto troca quando a tela tem mais de um WhatsApp (C02: cliente e corretor)', () => {
		const html = renderToStaticMarkup(
			<BotaoWhatsApp telefone="83999124477" rotulo="WhatsApp do corretor" de="Carlos" />,
		)

		expect(html).toContain('WhatsApp do corretor')
		expect(html).toContain('aria-label="WhatsApp de Carlos"')
	})

	it('sem telefone, não há link', () => {
		expect(renderToStaticMarkup(<BotaoWhatsApp telefone={null} forma="link" />)).not.toContain('href=')
	})
})
