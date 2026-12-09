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
		expect(TERMOS_VIGENTES).toBe('2026-12.2')
	})

	it('a página renderizada traz a versão vigente e o WhatsApp geral da DW para a exclusão', () => {
		const html = renderToStaticMarkup(createElement(Termos))
		expect(html).toContain(`data-versao="${TERMOS_VIGENTES}"`)
		expect(html).toContain(`Versão ${TERMOS_VIGENTES}`)
		expect(html).toContain(`href="${WHATSAPP}"`)
	})

	/** Spec de 17/11 (identidade no celular): o que se fotografa, onde se compara, o que vai à DW e a autorização à parte. */
	it('desde a 2026-12, a confirmação de identidade no celular: o rosto não sai do aparelho, sem empresa de fora', () => {
		const texto = renderToStaticMarkup(createElement(Termos))
			.replace(/<[^>]+>/g, ' ')
			.replace(/\s+/g, ' ')
		expect(TERMOS_VIGENTES).toBe('2026-12.2')
		expect(texto).toContain('Confirmação de identidade')
		expect(texto).toContain('A comparação é feita no seu próprio celular')
		expect(texto).toContain('A foto do seu rosto não sai do celular')
		// as notas vão à DW e ficam na auditoria (revisão final da task 29): o texto as nomeia
		expect(texto).toContain('o resultado da comparação, com as notas que o celular deu,')
		expect(texto).toMatch(/autorização à parte/)
		expect(texto).not.toContain('Didit')
	})

	it('a 2026-12.2 traz a Duda e quem hospeda o sistema, sem dizer mais que ninguém além da equipe recebe', () => {
		const texto = renderToStaticMarkup(createElement(Termos))
			.replace(/<[^>]+>/g, ' ')
			.replace(/\s+/g, ' ')
		expect(texto).toContain('Conversa com a Duda')
		expect(texto).toContain('as suas mensagens vão para a Anthropic, uma empresa dos Estados Unidos')
		expect(texto).toContain('A conversa não fica ligada ao seu cadastro')
		for (const empresa of ['Supabase', 'Render', 'Resend', 'Google']) expect(texto).toContain(empresa)
		expect(texto).not.toContain('ninguém além dessas pessoas')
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
