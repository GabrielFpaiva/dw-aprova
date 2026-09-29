import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const alertas = await import('./perfil/Alertas.stories')
const { Alertas } = await import('./perfil/Alertas')
const disponibilidade = await import('./correspondente/Disponibilidade.stories')
const { Disponibilidade } = await import('./correspondente/Disponibilidade')

/**
 * #134: a navbar escondeu o sino até a central de notificações existir. Texto que promete
 * "notificação no Hub" ou "central de notificações" aponta para um canal que ninguém vê.
 */
const PROMESSA = /notifica[çc]/i

describe('hub · nenhuma tela promete a central de notificações', () => {
	it('G04 · alertas por e-mail', () => {
		const html = renderToStaticMarkup(
			<Alertas {...(alertas.Padrao.args as ComponentProps<typeof Alertas>)} />,
		)
		expect(html).not.toMatch(PROMESSA)
	})
	it('C06 · minha disponibilidade', () => {
		const html = renderToStaticMarkup(
			<Disponibilidade {...(disponibilidade.Padrao.args as ComponentProps<typeof Disponibilidade>)} />,
		)
		expect(html).not.toMatch(PROMESSA)
	})
})
