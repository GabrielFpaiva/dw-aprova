import { describe, expect, it } from 'bun:test'
import { resolve } from 'node:path'
import { emailDoConvite, VALIDO_ATE } from './ConvidarUsuario'

const LINK = 'https://hub.dw.com.br/dwhub/convite/tok?email=a%40b.com&nome=Maria&papel=CORRETOR'
const EXPIRA_EM = new Date('2026-11-03T15:00:00.000Z')

describe('e-mail do convite', () => {
	/**
	 * O fuso vem da constante, não do processo: numa máquina em UTC-3, um formatador sem `timeZone` também daria 12:00
	 * e o texto sozinho não pegaria a volta do bug (revisão da frente B da task 119).
	 */
	it('o "Válido até" é formatado no fuso de Fortaleza, seja qual for o fuso da máquina', () => {
		expect(VALIDO_ATE.resolvedOptions().timeZone).toBe('America/Fortaleza')
	})

	/**
	 * E o `emailDoConvite` usa esse fuso: roda num processo filho em Tóquio (UTC+9), longe de UTC e de UTC-3, sem mexer
	 * no fuso deste processo. Um formatador sem `timeZone` daria 04/11, 00:00 (revisão da frente B da task 119).
	 */
	it('o e-mail sai com o "Válido até" de Fortaleza mesmo num processo em outro fuso', async () => {
		const script = [
			"await import('reflect-metadata')",
			"const { emailDoConvite } = await import('./src/equipe/usecases/ConvidarUsuario')",
			"const { texto } = emailDoConvite('Maria', 'https://x.com', new Date('2026-11-03T15:00:00.000Z'))",
			'console.log(/Válido até [^\\n]*/.exec(texto)?.[0])',
		].join('\n')
		const filho = Bun.spawn(['bun', '-e', script], {
			cwd: resolve(import.meta.dir, '../../..'),
			env: { ...process.env, TZ: 'Asia/Tokyo' },
			stdout: 'pipe',
			stderr: 'pipe',
		})

		const saida = await new Response(filho.stdout).text()
		await filho.exited

		expect(saida.trim()).toBe('Válido até 03/11/2026, 12:00.')
	}, 20000)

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

	it('a frase manda usar o link e não promete um botão, no html e no texto', () => {
		const { html, texto } = emailDoConvite('Maria', LINK, EXPIRA_EM)
		const frase = 'Use o link abaixo para criar sua senha e ativar a verificação em duas etapas.'

		expect(html).toContain(frase)
		expect(texto).toContain(frase)
		expect(html).not.toContain('Clique no botão')
		expect(texto).not.toContain('Clique no botão')
	})

	it('o texto leva o link por extenso, sem tag, e o nome sem escape', () => {
		const { texto } = emailDoConvite('Maria <b>', LINK, EXPIRA_EM)

		expect(texto).toContain(`Aceitar o convite: ${LINK}`)
		expect(texto).toContain('Maria <b>')
		expect(texto).not.toContain('&amp;')
	})
})
