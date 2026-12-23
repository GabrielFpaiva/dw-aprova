import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeProtocolo, problemaDoProtocolo } from './DialogoDeProtocolo'

/** Revisão da #441: o envio forçado sem protocolo se completa depois, pela C02. */
describe('hub · C02 registrar o protocolo do envio feito por fora', () => {
	it('confere o protocolo aparado, de 1 a 200 caracteres', () => {
		expect(problemaDoProtocolo('   ')).toBe('Escreva o protocolo que o banco deu ao envio.')
		expect(problemaDoProtocolo('x'.repeat(201))).toContain('no máximo 200')
		expect(problemaDoProtocolo(' CX-1 ')).toBeNull()
	})

	it('sem protocolo o primário espera; com ele, liga', () => {
		const vazio = renderToStaticMarkup(<DialogoDeProtocolo subtitulo="Ana · T2" protocolo="" />)
		expect(vazio).toMatch(/<button[^>]*disabled[^>]*title="Escreva o protocolo que o banco deu ao envio."/)
		const pronto = renderToStaticMarkup(<DialogoDeProtocolo subtitulo="Ana · T2" protocolo="CX-1" />)
		expect(pronto).not.toMatch(/<button[^>]*disabled[^>]*>[^<]*<[^>]*>[^<]*Registrar protocolo/)
	})
})
