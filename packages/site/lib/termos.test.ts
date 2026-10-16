import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TERMOS_VIGENTES } from '../../api/src/identificacao/objects/termos'
import { Termos } from '../components/termos/Termos'
import { WHATSAPP } from './conteudo'
import { ROTAS_PUBLICAS } from './site'

describe('termos do app (task 29, frente 3)', () => {
	it('a página existe e é rota pública', () => {
		expect(ROTAS_PUBLICAS).toContain('/termos')
	})

	it('a página publica a mesma versão que a API exige', () => {
		const fonte = readFileSync(join(import.meta.dir, '..', 'components', 'termos', 'Termos.tsx'), 'utf8')
		expect(fonte).toContain('TERMOS_VIGENTES')
		expect(TERMOS_VIGENTES).toBe('2026-10')
	})

	it('a página renderizada traz a versão vigente e o WhatsApp geral da DW para a exclusão', () => {
		const html = renderToStaticMarkup(createElement(Termos))
		expect(html).toContain(`data-versao="${TERMOS_VIGENTES}"`)
		expect(html).toContain(`Versão ${TERMOS_VIGENTES}`)
		expect(html).toContain(`href="${WHATSAPP}"`)
	})
})
