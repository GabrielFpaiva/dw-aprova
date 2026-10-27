import { describe, expect, it } from 'bun:test'
import { emailDoConvite } from './ConvidarUsuario'

const LINK = 'https://hub.dw.com.br/dwhub/convite/tok?email=a%40b.com&nome=Maria&papel=CORRETOR'
const EXPIRA_EM = new Date('2026-11-03T15:00:00.000Z')

describe('e-mail do convite', () => {
	it('escapa o nome do convidado, sem deixar tag no html', () => {
		const { html } = emailDoConvite('<script>alert(1)</script>', LINK, EXPIRA_EM)

		expect(html).not.toContain('<script>')
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
	})

	it('escapa o href do convite: o & da query vira &amp;', () => {
		const { html } = emailDoConvite('Maria', LINK, EXPIRA_EM)

		expect(html).toContain(`href="${LINK.replaceAll('&', '&amp;')}"`)
		expect(html).not.toContain(`href="${LINK}"`)
	})

	it('traz o botão "Aceitar o convite" e o "Válido até" no fuso de Fortaleza', () => {
		const { html, texto } = emailDoConvite('Maria', LINK, EXPIRA_EM)

		expect(html).toContain('Aceitar o convite')
		// 15:00 UTC é 12:00 em Fortaleza (UTC-3, sem horário de verão)
		expect(html).toContain('Válido até 03/11/2026, 12:00')
		expect(texto).toContain('Válido até 03/11/2026, 12:00')
	})

	it('o texto leva o link por extenso, sem tag, e o nome sem escape', () => {
		const { texto } = emailDoConvite('Maria <b>', LINK, EXPIRA_EM)

		expect(texto).toContain(`Aceitar o convite: ${LINK}`)
		expect(texto).toContain('Maria <b>')
		expect(texto).not.toContain('&amp;')
	})
})
