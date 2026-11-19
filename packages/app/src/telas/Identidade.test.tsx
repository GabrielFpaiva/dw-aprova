import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Identidade } from './Identidade'

const nada = () => {}

describe('04A · Identidade', () => {
	/** O "nem repassamos" contradizia o aceite logo abaixo (ruling de 20/10, pen da #306); desde 17/11, sem a Didit. */
	it('a conferência é no celular, e o aceite é só da DW', () => {
		const html = renderToStaticMarkup(
			<Identidade aceito={false} aoAceitar={nada} aoComecar={nada} aoVoltar={nada} />,
		)
		expect(html).toContain('Suas informações só são usadas para confirmar que é você.')
		expect(html).not.toContain('nem repassamos')
		expect(html).toContain('A conferência é feita aqui no seu celular. A foto do seu rosto não sai dele.')
		expect(html).not.toContain('Didit')
	})
})
