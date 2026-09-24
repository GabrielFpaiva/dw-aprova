import { describe, expect, it } from 'bun:test'
import { CircleHelp } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CampoDeEscolha } from './CampoDeEscolha'

const opcoes = [
	{ valor: 'sim', rotulo: 'Sim' },
	{ valor: 'nao', rotulo: 'Não' },
]

describe('hub · CampoDeEscolha', () => {
	/** A C04 marca a pergunta que o PDF não respondeu como erro, igual ao `Campo` (revisão da branch). */
	it('com erro, pinta como erro e o texto do erro toma o lugar da ajuda', () => {
		const html = renderToStaticMarkup(
			<CampoDeEscolha
				rotulo="Servidor?"
				icone={CircleHelp}
				opcoes={opcoes}
				ajuda="do PDF"
				erro="Responda sim ou não."
			/>,
		)
		expect(html).toContain('data-erro="true"')
		expect(html).toContain('aria-invalid="true"')
		expect(html).toContain('Responda sim ou não.')
		expect(html).not.toContain('do PDF')
	})
	it('sem erro, só a ajuda', () => {
		const html = renderToStaticMarkup(
			<CampoDeEscolha rotulo="Servidor?" icone={CircleHelp} opcoes={opcoes} ajuda="do PDF" />,
		)
		expect(html).not.toContain('data-erro')
		expect(html).toContain('do PDF')
	})
})
