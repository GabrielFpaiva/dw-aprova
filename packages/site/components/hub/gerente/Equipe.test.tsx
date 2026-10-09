import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/equipe', useRouter: () => ({}) }))
const { Padrao } = await import('./Equipe.stories')
const { Equipe } = await import('./Equipe')

type Props = ComponentProps<typeof Equipe>

/** Task 92 (reunião de 08/10): todo papel tem WhatsApp, e a A11 o põe à vista para o Gerente. */
describe('hub · A11 WhatsApp da equipe', () => {
	const base = Padrao.args as Props

	it('com a API que manda o número, a coluna CONTATO leva ao WhatsApp de cada pessoa', () => {
		const [primeiro, ...resto] = base.pessoas
		const html = renderToStaticMarkup(
			<Equipe
				{...base}
				pessoas={[
					{ ...(primeiro as (typeof base.pessoas)[number]), whatsapp: '83977776666' },
					...resto.map(p => ({ ...p, whatsapp: null })),
				]}
			/>,
		)

		expect(html).toContain('CONTATO')
		expect(html).toContain('href="https://wa.me/5583977776666"')
	})

	it('com a API de antes (sem o campo), a A11 fica como no pen', () => {
		expect(renderToStaticMarkup(<Equipe {...base} />)).not.toContain('CONTATO')
	})
})
