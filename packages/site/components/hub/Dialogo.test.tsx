import { describe, expect, it } from 'bun:test'
import { Check, Info } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Dialogo, naParada, paradasDoTab, paraOndeOFocoVolta } from './Dialogo'

function dialogo(titulo: string) {
	return (
		<Dialogo
			topo={126}
			icone={Info}
			tom="navy"
			titulo={titulo}
			subtitulo="O que acontece depois"
			primario={{ rotulo: 'Salvar', icone: Check }}
		>
			<p>corpo</p>
		</Dialogo>
	)
}

/** O texto que um atributo do diálogo aponta, pelo `id`. */
function apontado(html: string, atributo: string) {
	const id = html.match(new RegExp(`role="dialog"[^>]*${atributo}="([^"]+)"`))?.[1]
	return { id, texto: id ? html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))?.[1] : undefined }
}

/** Anexo B da supertask de 29/09, P2 da frente N2: diálogo sem `aria-describedby` e com `id` fixo. */
describe('hub · Dialogo', () => {
	it('é nomeado pelo título e descrito pelo subtítulo', () => {
		const html = renderToStaticMarkup(dialogo('Cancelar negociação'))
		expect(apontado(html, 'aria-labelledby').texto).toBe('Cancelar negociação')
		expect(apontado(html, 'aria-describedby').texto).toBe('O que acontece depois')
	})

	it('dois diálogos na mesma página não repetem o id do título', () => {
		const html = renderToStaticMarkup(
			<>
				{dialogo('Um')}
				{dialogo('Outro')}
			</>,
		)
		const ids = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map(m => m[1])
		expect(ids).toHaveLength(2)
		expect(new Set(ids).size).toBe(2)
	})
})

/**
 * Review da task 46: um grupo de radio é uma parada só do Tab, no marcado. Com o segundo marcado (a
 * finalidade "Outro" da C07), o Shift+Tab a partir dele saía do diálogo: a trava só conhecia o primeiro.
 */
describe('hub · as paradas do Tab num diálogo', () => {
	const radio = (name: string, checked = false) => ({ tagName: 'INPUT', type: 'radio', name, checked })
	const botao = () => ({ tagName: 'BUTTON' })

	it('o grupo de radio para só no marcado', () => {
		const [a, b, c] = [radio('finalidade'), radio('finalidade', true), radio('finalidade')]
		const fechar = botao()
		expect(paradasDoTab([a, b, c, fechar])).toEqual([b, fechar])
	})

	it('sem marcado, para no primeiro do grupo; grupos diferentes são paradas diferentes', () => {
		const [a, b] = [radio('finalidade'), radio('finalidade')]
		const outro = radio('motivo', true)
		expect(paradasDoTab([a, b, outro])).toEqual([a, outro])
	})

	it('o foco em qualquer radio do grupo está na parada do grupo', () => {
		const [a, b] = [radio('finalidade'), radio('finalidade', true)]
		expect(naParada(a, b)).toBe(true)
		expect(naParada(radio('motivo'), b)).toBe(false)
		expect(naParada(null, b)).toBe(false)
		const fechar = botao()
		expect(naParada(fechar, fechar)).toBe(true)
		expect(naParada(botao(), fechar)).toBe(false)
	})
})

/** Revisão da PR B (task 101): fechar com o controle que abriu já fora da página deixava o foco no body. */
describe('hub · Dialogo · para onde o foco volta ao fechar', () => {
	const no = (isConnected: boolean) => ({ isConnected, focus() {} })

	it('volta a quem abriu, se ele continua na página', () => {
		const antes = no(true)
		expect(paraOndeOFocoVolta(antes, { retorno: () => no(true), primeiroDaTela: () => no(true) })).toBe(antes)
	})

	it('quem abriu saiu da página (a linha relida perdeu o botão): vai ao retorno que a tela passou', () => {
		const retorno = no(true)
		expect(paraOndeOFocoVolta(no(false), { retorno: () => retorno, primeiroDaTela: () => no(true) })).toBe(
			retorno,
		)
	})

	it('sem retorno, vai ao primeiro focável da tela', () => {
		const primeiro = no(true)
		expect(paraOndeOFocoVolta(no(false), { primeiroDaTela: () => primeiro })).toBe(primeiro)
		expect(paraOndeOFocoVolta(no(false), { retorno: () => null, primeiroDaTela: () => primeiro })).toBe(
			primeiro,
		)
	})

	it('sem nada para receber, não foca nada', () => {
		expect(paraOndeOFocoVolta(no(false), {})).toBeNull()
	})
})
