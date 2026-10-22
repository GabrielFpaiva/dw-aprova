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

const comSaudacao = (props: Partial<Parameters<typeof Explorar>[0]> = {}) =>
	renderToStaticMarkup(
		<Explorar
			itens={[]}
			busca=""
			aoBuscar={() => {}}
			faixa={null}
			aoAbrir={() => {}}
			aoIrPara={() => {}}
			{...props}
		/>,
	)

/** O título da tela, inteiro: a saudação mora no `h1`. */
const titulo = (markup: string) => /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(markup)?.[1] ?? ''
const paraOLeitor = (h1: string) => /<span class="sr-only">([^<]*)<\/span>/.exec(h1)?.[1]
const naTela = (h1: string) =>
	/<span class="absolute inset-0">([\s\S]*?)<\/span><\/span>$/.exec(h1)?.[1] ?? ''

describe('13 · Explorar, a saudação (task 114)', () => {
	it('sem saudação dada, a do desenho: sem nome e com a frase do pen, parada', () => {
		const h1 = titulo(comSaudacao())
		expect(paraOLeitor(h1)).toBe('Olá! Qual será o seu lar?')
		expect(naTela(h1)).toBe('Olá! Qual será o seu lar?')
	})

	it('com o nome do cadastro, "Olá, Ana!" e a frase', () => {
		const h1 = titulo(comSaudacao({ saudacao: { nome: 'Ana', frase: 'Tudo bem com você?', digitar: false } }))
		expect(paraOLeitor(h1)).toBe('Olá, Ana! Tudo bem com você?')
	})

	it('digitando, o leitor de tela já tem a frase inteira, e a tela começa só com o "Olá" e o cursor', () => {
		const h1 = titulo(comSaudacao({ saudacao: { nome: null, frase: 'Tudo bem com você?', digitar: true } }))
		expect(paraOLeitor(h1)).toBe('Olá! Tudo bem com você?')
		expect(naTela(h1)).toContain('Olá! ')
		expect(naTela(h1)).not.toContain('Tudo')
		expect(naTela(h1)).toContain('cursor-da-saudacao')
	})

	it('a frase inteira fica guardando o lugar por baixo, e a altura não pula enquanto digita', () => {
		const h1 = titulo(comSaudacao({ saudacao: { nome: null, frase: 'Tudo bem com você?', digitar: true } }))
		expect(h1).toContain('<span class="invisible">Olá! Tudo bem com você?</span>')
	})

	it('com o nome ainda a caminho, não digita nada: só guarda o lugar', () => {
		const h1 = titulo(
			comSaudacao({ saudacao: { nome: null, frase: 'Tudo bem com você?', digitar: true, aguardando: true } }),
		)
		expect(h1).not.toContain('cursor-da-saudacao')
		expect(h1).toContain('<span class="invisible">Olá! Tudo bem com você?</span>')
	})
})
