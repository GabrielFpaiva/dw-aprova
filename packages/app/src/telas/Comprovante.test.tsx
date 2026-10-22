import { describe, expect, it } from 'bun:test'
import { CaretRight } from '@phosphor-icons/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Comprovante } from './Comprovante'

const base = {
	progresso: { enviados: 3, total: 4 },
	aoEnviarFoto: () => {},
	aoEnviarArquivo: () => {},
	aoVoltar: () => {},
}
/** Os botões da tela, menos o "Voltar" do topo. */
const botoes = (html: string) =>
	[...html.matchAll(/<button[^>]*>.*?<\/button>/g)]
		.map(m => m[0])
		.filter(b => !b.includes('aria-label="Voltar"'))

describe('05E · Comprovante: o cartão é informativo, as ações são as duas opções (106.1)', () => {
	it('o cartão não é botão, não tem seta nem "Enviar", nem rótulo de ação', () => {
		const html = renderToStaticMarkup(<Comprovante {...base} />)
		expect(html).toContain('Com o seu nome e endereço')
		expect(html).not.toContain('aria-label="Enviar Comprovante de residência"')
		expect(html).not.toMatch(/>Enviar</)
		const porBotao = botoes(html)
		expect(porBotao).toHaveLength(2)
		expect(porBotao[0]).toContain('Enviar foto')
		expect(porBotao[1]).toContain('Enviar arquivo')
	})

	it('só as duas opções levam seta: o cartão não tem a dele', () => {
		const html = renderToStaticMarkup(<Comprovante {...base} />)
		const seta = renderToStaticMarkup(<CaretRight weight="bold" />).match(/<path d="[^"]+"/)?.[0]
		expect(seta).toBeDefined()
		expect(html.split(seta as string)).toHaveLength(3)
	})

	it('enviando: as duas opções ficam ocupadas e dizem "Enviando…"; o cartão não', () => {
		const html = renderToStaticMarkup(<Comprovante {...base} ocupado />)
		const porBotao = botoes(html)
		expect(porBotao).toHaveLength(2)
		for (const b of porBotao) {
			expect(b).toContain('aria-busy="true"')
			expect(b).toContain('Enviando…')
			expect(b).not.toContain(' disabled')
		}
		expect(html).toContain('Com o seu nome e endereço')
	})

	it('sem envio em voo, nada diz "Enviando…"', () => {
		expect(renderToStaticMarkup(<Comprovante {...base} />)).not.toContain('Enviando…')
	})
})
