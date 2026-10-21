import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TERMOS_VIGENTES } from '../../api/src/identificacao/objects/termos'
import PaginaDosTermos from '../app/(marketing)/termos/page'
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
		expect(TERMOS_VIGENTES).toBe('2026-11')
	})

	it('a página renderizada traz a versão vigente e o WhatsApp geral da DW para a exclusão', () => {
		const html = renderToStaticMarkup(createElement(Termos))
		expect(html).toContain(`data-versao="${TERMOS_VIGENTES}"`)
		expect(html).toContain(`Versão ${TERMOS_VIGENTES}`)
		expect(html).toContain(`href="${WHATSAPP}"`)
	})

	/** Spec da frente 4, "Site": o que, quem processa, o que fica guardado e o consentimento à parte na 04A. */
	it('a 2026-11 traz a confirmação de identidade: rosto e CPF, a Didit na UE, o que ela apaga e a autorização à parte', () => {
		const texto = renderToStaticMarkup(createElement(Termos))
			.replace(/<[^>]+>/g, ' ')
			.replace(/\s+/g, ' ')
		expect(texto).toContain('Confirmação de identidade')
		expect(texto).toContain('foto do seu documento')
		expect(texto).toMatch(/rosto/)
		expect(texto).toMatch(/CPF, para conferir com o número do documento/)
		expect(texto).toContain('Didit, empresa da Espanha, na União Europeia')
		expect(texto).toMatch(/a Didit apaga a verificação e o seu cadastro nela/)
		expect(texto).toContain('nunca a foto do seu rosto')
		expect(texto).toMatch(/autorização à parte/)
	})

	it('o arquivo da versão não importa nada: o site e o app o leem só pela constante', () => {
		const fonte = readFileSync(
			join(import.meta.dir, '..', '..', 'api', 'src', 'identificacao', 'objects', 'termos.ts'),
			'utf8',
		)
		expect(fonte).not.toMatch(/^\s*import\b/m)
		expect(fonte).not.toMatch(/\brequire\(/)
	})

	it('sem foto de capa, a barra fica no tom claro e ganha fundo pelo sentinela do título', () => {
		const html = renderToStaticMarkup(createElement(PaginaDosTermos))
		expect(html).toContain('data-tom="claro"')
		expect(html).not.toContain('data-tom="escuro"')
		expect(html).toContain('data-fim-da-capa')
	})
})
