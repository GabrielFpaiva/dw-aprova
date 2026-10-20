import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Identidade } from './Identidade'

const nada = () => {}

describe('04A · Identidade', () => {
	/** O "nem repassamos" contradizia o aceite logo abaixo, que autoriza a Didit (ruling de 20/10, pen da #306). */
	it('a proteção dos dados diz que só a Didit usa as informações', () => {
		const html = renderToStaticMarkup(
			<Identidade aceito={false} aoAceitar={nada} aoComecar={nada} aoVoltar={nada} />,
		)
		expect(html).toContain('Não vendemos suas informações. Só a Didit as usa para confirmar que é você.')
		expect(html).not.toContain('nem repassamos')
	})
})
