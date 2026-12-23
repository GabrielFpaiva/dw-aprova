import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RegrasDaDistribuicao } from '@/lib/hub/distribuicao'
import { SeloDaDistribuicao } from './SeloDaDistribuicao'

const REGRAS: RegrasDaDistribuicao = {
	prazoDoAceiteMinutos: 5,
	tentativas: 3,
	abreAs: 8,
	fechaAs: 20,
	cobrancaMinutos: 60,
	avisoAGerenteMinutos: 180,
	perdidosParaPausar: 2,
	semNinguemMinutos: 10,
}
const AGORA = new Date('2026-12-21T10:00:00-03:00')

/** O selo fixo da barra do corretor (21/12): a situação à vista, e o menu com pausar e voltar. */
describe('hub · selo da distribuição na barra do corretor', () => {
	it('recebendo: o selo verde, fechado', () => {
		const html = renderToStaticMarkup(
			<SeloDaDistribuicao
				eu={{ situacao: 'RECEBENDO', pausadaAte: null }}
				regras={REGRAS}
				agora={AGORA}
				aoEscolher={() => {}}
			/>,
		)
		expect(html).toContain('data-slot="selo-da-distribuicao"')
		expect(html).toContain('data-tom="green"')
		expect(html).toContain('Recebendo leads')
		expect(html).toContain('aria-expanded="false"')
		expect(html).not.toContain('Pausar por 1 hora')
	})

	it('aberto, recebendo: pausar por 1 hora ou até amanhã', () => {
		const html = renderToStaticMarkup(
			<SeloDaDistribuicao
				eu={{ situacao: 'RECEBENDO', pausadaAte: null }}
				regras={REGRAS}
				agora={AGORA}
				aoEscolher={() => {}}
				abertoDeInicio
			/>,
		)
		expect(html).toContain('Distribuição automática')
		expect(html).toContain('Pausar por 1 hora')
		expect(html).toContain('Pausar até amanhã')
		expect(html).not.toContain('Voltar a receber')
	})

	it('pausado sozinho: diz até quando, por quê, e oferece voltar', () => {
		const html = renderToStaticMarkup(
			<SeloDaDistribuicao
				eu={{ situacao: 'PAUSADO_SOZINHO', pausadaAte: '2026-12-22T11:00:00.000Z' }}
				regras={REGRAS}
				agora={AGORA}
				aoEscolher={() => {}}
				abertoDeInicio
			/>,
		)
		expect(html).toContain('Pausado até amanhã, 8h')
		expect(html).toContain('data-tom="warn"')
		expect(html).toContain('não responder 2 leads seguidos')
		expect(html).toContain('Voltar a receber')
		expect(html).not.toContain('Pausar por 1 hora')
	})

	it('a escolha em andamento fica inerte, e a falha aparece no menu', () => {
		const html = renderToStaticMarkup(
			<SeloDaDistribuicao
				eu={{ situacao: 'RECEBENDO', pausadaAte: null }}
				regras={REGRAS}
				agora={AGORA}
				salvando="UMA_HORA"
				erro="Não foi possível salvar. Tente de novo."
				aoEscolher={() => {}}
				abertoDeInicio
			/>,
		)
		expect(html).toContain('Salvando…')
		expect(html).toContain('aria-busy="true"')
		expect(html).toContain('role="alert"')
	})
})
