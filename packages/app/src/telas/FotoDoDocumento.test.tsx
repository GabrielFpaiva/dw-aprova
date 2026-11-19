import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ConfiraAFoto } from './ConfiraAFoto'
import { FotoDoDocumento } from './FotoDoDocumento'

const nada = () => {}

describe('04B · Foto do documento', () => {
	it('pede a frente e depois o verso, com a câmera e a galeria', () => {
		const frente = renderToStaticMarkup(<FotoDoDocumento lado="frente" aoEscolher={nada} aoVoltar={nada} />)
		expect(frente).toContain('Envie seu documento')
		expect(frente).toContain('Pode ser o RG ou a CNH. Primeiro a frente, depois o verso.')
		expect(frente).toContain('Fotografar documento')
		expect(frente).toContain('Escolher da galeria')
		expect(frente).toContain('capture="environment"')
		const verso = renderToStaticMarkup(<FotoDoDocumento lado="verso" aoEscolher={nada} aoVoltar={nada} />)
		expect(verso).toContain('Agora o verso')
		expect(verso).toContain('Vire o documento e fotografe o outro lado.')
	})

	it('o erro vai abaixo das opções', () => {
		const html = renderToStaticMarkup(
			<FotoDoDocumento
				lado="frente"
				aoEscolher={nada}
				aoVoltar={nada}
				erro="Essa foto não abriu. Tire outra."
			/>,
		)
		expect(html).toContain('role="alert"')
		expect(html).toContain('Essa foto não abriu. Tire outra.')
	})
})

describe('04C · Confira a foto', () => {
	it('com o rosto achado: o selo, "Continuar" e "Refazer a foto"', () => {
		const html = renderToStaticMarkup(
			<ConfiraAFoto rostoEncontrado aoContinuar={nada} aoRefazer={nada} aoVoltar={nada} />,
		)
		expect(html).toContain('Confira a foto')
		expect(html).toContain('Rosto encontrado no documento')
		expect(html).toContain('Continuar')
		expect(html).toContain('Refazer a foto')
	})

	it('sem rosto: pede outra foto, e só "Refazer a foto"', () => {
		const html = renderToStaticMarkup(
			<ConfiraAFoto rostoEncontrado={false} aoContinuar={nada} aoRefazer={nada} aoVoltar={nada} />,
		)
		expect(html).toContain('Não achamos o rosto')
		expect(html).toContain('Tire de novo sem reflexo, com o documento inteiro na foto.')
		expect(html).toContain('Rosto não encontrado')
		expect(html).not.toContain('Continuar')
	})
})
