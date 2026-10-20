import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MinhaNegociacao } from '../api/tipos'
import { contatoDoCorretor } from '../lib/corretor'
import { MinhaCompraNegociacao } from './MinhaCompra'

const NEGOCIACAO: MinhaNegociacao = {
	id: 'n1',
	etapa: 'INICIADA',
	empreendimentoId: null,
	preferenciaAndar: 'TERREO',
	unidadeId: null,
	bloco: null,
	numero: null,
	valor: null,
	corretor: { primeiroNome: 'Ana', whatsapp: null },
	atualizadoEm: null,
}

const html = (corretor: MinhaNegociacao['corretor']) =>
	renderToStaticMarkup(
		<MinhaCompraNegociacao
			aoIr={() => {}}
			negociacao={{ ...NEGOCIACAO, corretor }}
			empreendimento={null}
			financiamento={null}
			etapas={[]}
			contato={contatoDoCorretor(corretor)}
			aoAbrirDocumentos={() => {}}
		/>,
	)

/** I5 da revisão do plano: o texto que manda falar com alguém acompanha o botão que a tela oferece. */
describe('20 · a troca de imóvel', () => {
	it('com o WhatsApp do corretor: fale com seu corretor', () => {
		expect(html({ primeiroNome: 'Ana', whatsapp: '83999124477' })).toContain('fale com seu corretor')
	})

	it('sem ele (o botão é o da DW): fale com a DW', () => {
		const pagina = html({ primeiroNome: 'Ana', whatsapp: null })
		expect(pagina).toContain('Para trocar de imóvel, fale com a DW.')
		expect(pagina).not.toContain('fale com seu corretor')
	})
})
