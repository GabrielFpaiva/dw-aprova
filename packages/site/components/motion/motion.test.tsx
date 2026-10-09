import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Escalona } from './Escalona'
import { palavrasDe, partesDe, RevelaLinhas } from './RevelaLinhas'
import { recorteDaCapa } from './useCapaAoRolar'

describe('RevelaLinhas', () => {
	it('parte o dois tons em forte e suave, e cada parte em palavras numa linha própria', () => {
		const blocos = palavrasDe(partesDe({ forte: 'Sua casa', suave: 'começa aqui' }))
		expect(blocos.map(b => b.parte.className)).toEqual(['lp-forte', 'lp-suave'])
		expect(blocos[1].palavras).toEqual([
			{ texto: 'começa', linha: 1 },
			{ texto: 'aqui', linha: 1 },
		])
	})

	it('o texto visível é o mesmo da frase: as máscaras não engolem os espaços', () => {
		const html = renderToStaticMarkup(<RevelaLinhas texto={{ forte: 'Sua casa', suave: 'começa aqui' }} />)
		const visivel = html.replace(/<span class="so-leitor">[^<]*<\/span>/, '').replace(/<[^>]+>/g, '')
		expect(visivel).toBe('Sua casa começa aqui')
		expect(html).toContain('data-mv="linhas"')
	})

	it('na carga, marca a animação de abertura com o atraso pedido', () => {
		const html = renderToStaticMarkup(<RevelaLinhas texto="Olá" carga atraso={0.9} />)
		expect(html).toContain('data-mv="linhas-carga"')
		expect(html).toContain('--mv-atraso:0.9s')
	})
})

describe('Escalona', () => {
	it('não esconde nada na marcação: o estado inicial é do CSS, sob a js-motion', () => {
		const html = renderToStaticMarkup(
			<Escalona como="ul">
				<li>a</li>
				<li>b</li>
			</Escalona>,
		)
		expect(html).toBe('<ul data-mv="escalona"><li>a</li><li>b</li></ul>')
	})
})

describe('recorteDaCapa', () => {
	it('começa na tela inteira e vira cartão de 24px antes de a capa sair', () => {
		expect(recorteDaCapa(0)).toBe('inset(0% 0% 0% 0% round 0px)')
		expect(recorteDaCapa(0.8)).toBe('inset(3% 4% 3% 4% round 24px)')
		expect(recorteDaCapa(1)).toBe(recorteDaCapa(0.8))
		expect(recorteDaCapa(-0.2)).toBe(recorteDaCapa(0))
	})
})
