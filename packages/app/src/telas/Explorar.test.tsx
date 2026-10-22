import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Explorar } from './Explorar'

const nada = () => {}
const html = () =>
	renderToStaticMarkup(
		<Explorar itens={[]} busca="" aoBuscar={nada} faixa={null} aoAbrir={nada} aoIrPara={nada} />,
	)

/** Task 109: o topo colorido com o avatar da cliente e a busca no cartão branco (`m4I76`). */
describe('13 · Explorar', () => {
	it('abre com o topo verde-claro, a saudação e o avatar da cliente', () => {
		const saida = html()
		expect(saida).toContain('bg-green-soft')
		expect(saida).toContain('Olá! Qual será o seu lar?')
		expect(saida).toContain('/mascote/cliente-explorar.png')
	})

	it('a busca é um cartão branco, não o campo `surface-warm` de antes', () => {
		const saida = html()
		expect(saida).toContain('shadow-busca')
		expect(saida).not.toContain('bg-surface-warm')
	})

	/** Revisão da #325: em 360 e 320 o texto de largura fixa (180) passava por baixo do avatar (200). Os dois acompanham a largura da tela. */
	it('o texto e o avatar são proporcionais à tela, para não se sobrepor em aparelho estreito', () => {
		const saida = html()
		expect(saida).toContain('w-5/12')
		expect(saida).toContain('w-1/2')
		expect(saida).not.toMatch(/[\s"]w-(45|50)[\s"]/)
	})
})
