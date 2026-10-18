import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { LIMITE_DO_COMPLEMENTO, LIMITE_DO_TEXTO_DA_RESPOSTA } from '@/lib/hub/pedidoDoTitular'
import { RecusarPedido } from './DialogosDoPedido'

const desligado = /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Recusar e responder/

describe('hub · A16.5 recusar pedido: o limite dos campos', () => {
	const base = {
		titular: 'Rafael Menezes',
		motivo: 'IDENTIDADE_NAO_CONFIRMADA' as const,
		complemento: 'Sem documento.',
		texto: 'Não conseguimos confirmar.',
	}

	it('dentro dos limites o primário fica ligado', () => {
		expect(renderToStaticMarkup(<RecusarPedido {...base} />)).not.toMatch(desligado)
	})

	it('complemento acima do limite desliga o primário e avisa no campo', () => {
		const html = renderToStaticMarkup(
			<RecusarPedido {...base} complemento={'a'.repeat(LIMITE_DO_COMPLEMENTO + 1)} />,
		)
		expect(html).toMatch(desligado)
		expect(html).toContain('Passou do limite de 1.000 caracteres')
	})

	it('resposta acima do limite desliga o primário e avisa no campo', () => {
		const html = renderToStaticMarkup(
			<RecusarPedido {...base} texto={'a'.repeat(LIMITE_DO_TEXTO_DA_RESPOSTA + 1)} />,
		)
		expect(html).toMatch(desligado)
		expect(html).toContain('Passou do limite de 5.000 caracteres')
	})

	it('o campo não corta a colagem: sem maxLength nativo', () => {
		expect(renderToStaticMarkup(<RecusarPedido {...base} />)).not.toContain('maxLength')
	})
})
