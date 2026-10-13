import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { PassarCarga } from './PassarCarga'

const destinos = [{ valor: '2', rotulo: 'Diego Barros' }]
const desligado = (rotulo: string) => new RegExp(`<button[^>]*disabled[^>]*>(?:(?!</button>).)*${rotulo}`)

describe('hub · D03.7 e D03.8 redistribuir pela linha', () => {
	it('do corretor vai a carteira; sem destino, o botão fica desligado', () => {
		const html = renderToStaticMarkup(
			<PassarCarga
				nome="Marina Souza"
				subtitulo="Corretora · 32 clientes na carteira"
				destinos={destinos}
				destinoId=""
			/>,
		)

		expect(html).toContain('Passar a carteira de Marina Souza')
		expect(html).toContain('Quem recebe a carteira')
		expect(html).toContain('Marina Souza continua na equipe, com a carteira vazia.')
		expect(html).toMatch(desligado('Passar a carteira'))
		expect(html).toContain('>Voltar<')
	})

	it('do correspondente vão os processos; com destino, deixa passar', () => {
		const html = renderToStaticMarkup(
			<PassarCarga
				doCorrespondente
				nome="Rodrigo Caldas"
				subtitulo="Correspondente · 23 processos abertos"
				destinos={destinos}
				destinoId="2"
			/>,
		)

		expect(html).toContain('Passar os processos de Rodrigo Caldas')
		expect(html).toContain('Quem recebe os processos')
		expect(html).not.toMatch(desligado('Passar os processos'))
	})
})
