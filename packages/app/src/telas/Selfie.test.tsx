import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Selfie } from './Selfie'

const nada = () => {}
const selfie = (props: Partial<Parameters<typeof Selfie>[0]> = {}) =>
	renderToStaticMarkup(<Selfie estado="pronta" aoComecar={nada} aoVoltar={nada} {...props} />)

describe('04D · Selfie', () => {
	it('pronta: o pedido de piscar, as dicas e "Começar", sem vídeo', () => {
		const html = selfie()
		expect(html).toContain('Agora uma foto do seu rosto')
		expect(html).toContain('Coloque o rosto dentro do círculo, olhe para a câmera e pisque.')
		expect(html).toContain('Tire óculos escuros e boné')
		expect(html).toContain('Começar')
		expect(html).not.toContain('<video')
	})

	it('medindo: o vídeo na câmera, sem vazar a selfie para fora dela', () => {
		expect(selfie({ estado: 'medindo' })).toContain('<video')
	})

	it('escuro: pede luz no lugar das dicas', () => {
		const html = selfie({ estado: 'medindo', escuro: true })
		expect(html).toContain('Está escuro. Acenda a luz ou chegue perto de uma janela.')
		expect(html).not.toContain('Tire óculos escuros e boné')
	})

	it('câmera negada: o texto de liberar a câmera, "Tentar de novo" e nenhum vídeo (Review Focus 4)', () => {
		const html = selfie({ estado: 'camera-negada' })
		expect(html).toContain('Libere a câmera nas configurações do celular para continuar.')
		expect(html).toContain('Tentar de novo')
		expect(html).not.toContain('<video')
	})

	it('os modelos que não carregaram: o aviso da internet e "Tentar de novo" (Review Focus 5)', () => {
		const html = selfie({ estado: 'nao-carregou' })
		expect(html).toContain('Não carregou. Confira a internet e tente de novo.')
		expect(html).toContain('Tentar de novo')
	})
})
