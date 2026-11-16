import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/regras' })
const { RegrasOperacionais } = await import('./RegrasOperacionais')
const { default: meta, G05 } = await import('./RegrasOperacionais.stories')
const props = { ...meta.args, ...G05.args } as Parameters<typeof RegrasOperacionais>[0]

/**
 * Task 124: o "Atender como corretor" (task 118, passo 3) saiu do menu do avatar e mora nas Configurações. O painel é
 * opcional: só a gerente que pode atuar como corretor o vê, e a story da G05 que a régua mede contra o pen fica igual.
 */
describe('hub · G05 o modo corretor nas Configurações', () => {
	it('com a opção, um painel com o botão "Atender como corretor"', () => {
		const html = renderToStaticMarkup(
			<RegrasOperacionais {...props} modoCorretor={{ aoAtender: () => {} }} />,
		)
		expect(html).toMatch(/aria-label="Modo corretor".*<button[^>]*>.*Atender como corretor<\/button>/)
	})

	it('sem a opção (quem não pode atuar como corretor, e o pen), nada muda', () => {
		expect(renderToStaticMarkup(<RegrasOperacionais {...props} />)).not.toContain('Atender como corretor')
	})
})
