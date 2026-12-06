import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AVISO_DE_PRIVACIDADE, PAGINA_DE_PRIVACIDADE } from './avisoDePrivacidade'
import { partesDaMensagem } from './partesDaMensagem'

describe('aviso de privacidade da Duda', () => {
	it('diz para que servem os dados e leva a página, numa mensagem só', () => {
		expect(AVISO_DE_PRIVACIDADE).toContain('atendimento')
		expect(AVISO_DE_PRIVACIDADE).toContain(PAGINA_DE_PRIVACIDADE)
		expect(partesDaMensagem(AVISO_DE_PRIVACIDADE)).toEqual([AVISO_DE_PRIVACIDADE])
	})

	it('a página existe no site, no domínio dele', () => {
		const site = readFileSync(join(import.meta.dir, '../../../../site/lib/site.ts'), 'utf8')
		const { origin, pathname } = new URL(PAGINA_DE_PRIVACIDADE)
		expect(site).toContain(`'${origin}'`)
		expect(site).toContain(`'${pathname}',`)
	})
})
