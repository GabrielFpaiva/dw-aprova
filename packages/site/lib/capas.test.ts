import { beforeEach, describe, expect, it } from 'bun:test'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CapaColaboradores } from '@/components/colaboradores/CapaColaboradores'
import { CapaComoFunciona } from '@/components/como-funciona/Storytelling'
import { CapaDuvidas } from '@/components/duvidas/Duvidas'
import { Hero } from '@/components/landing/Hero'
import {
	type AmbienteDoAquecimento,
	aquecerCapas,
	CAPA_DA_ROTA,
	type CapaOtimizada,
	capaDaRota,
	capasParaAquecer,
	esquecerCapasAquecidas,
	TAMANHOS_DA_CAPA,
} from './capas'
import { COMO_FUNCIONA, NAVEGACAO } from './conteudo'
import { MIDIA_COLABORADORES } from './corretores'
import { MIDIA_DUVIDAS } from './duvidas'
import { HOME } from './home'

describe('capas · a foto de cada rota da barra', () => {
	it('toda rota da barra tem a foto que a abre', () => {
		for (const { href } of NAVEGACAO) expect(CAPA_DA_ROTA[href]).toBeString()
		expect(CAPA_DA_ROTA).toEqual({
			'/': HOME.hero.foto,
			'/como-funciona': COMO_FUNCIONA.midia.abertura,
			'/colaboradores': MIDIA_COLABORADORES,
			'/duvidas': MIDIA_DUVIDAS,
		})
	})

	it('a capa sai pelo otimizador, com o srcSet de tela cheia', () => {
		const capa = capaDaRota('/colaboradores')
		const otimizada = `/_next/image?url=${encodeURIComponent(MIDIA_COLABORADORES)}`
		expect(capa.src).toStartWith(otimizada)
		expect(capa.sizes).toBe(TAMANHOS_DA_CAPA)
		const candidatos = capa.srcSet.split(', ')
		expect(candidatos.length).toBeGreaterThan(1)
		for (const c of candidatos)
			expect(c).toMatch(new RegExp(`^${otimizada.replace(/[?]/g, '\\?')}&w=\\d+&q=\\d+ \\d+w$`))
	})

	it('aquece as das outras rotas, não a da página em que a pessoa está', () => {
		expect(capasParaAquecer('/colaboradores')).toEqual([
			capaDaRota('/'),
			capaDaRota('/como-funciona'),
			capaDaRota('/duvidas'),
		])
		expect(capasParaAquecer('/dwhub')).toHaveLength(NAVEGACAO.length)
	})
})

/** O `srcset` e o `sizes` da única `img` de capa que o componente desenha. */
function imagemDesenhada(elemento: ReactElement): { srcSet: string; sizes: string } {
	const html = renderToStaticMarkup(elemento)
	const imgs = html.match(/<img[^>]*>/g) ?? []
	expect(imgs).toHaveLength(1)
	const img = imgs[0] ?? ''
	const atributo = (nome: string) =>
		img.match(new RegExp(` ${nome}="([^"]*)"`, 'i'))?.[1]?.replaceAll('&amp;', '&') ?? ''
	return { srcSet: atributo('srcSet'), sizes: atributo('sizes') }
}

describe('capas · a capa desenhada é a que se aquece (C-F3)', () => {
	const casos: [keyof typeof CAPA_DA_ROTA, () => ReactElement][] = [
		['/', () => createElement<{ movimento?: boolean }>(Hero, { movimento: false })],
		['/como-funciona', () => createElement(CapaComoFunciona)],
		['/colaboradores', () => createElement(CapaColaboradores)],
		['/duvidas', () => createElement(CapaDuvidas)],
	]
	for (const [rota, elemento] of casos) {
		it(`${rota}: o mesmo srcSet e o mesmo sizes`, () => {
			const { srcSet, sizes } = capaDaRota(rota)
			expect(imagemDesenhada(elemento())).toEqual({ srcSet, sizes })
		})
	}
})

describe('capas · aquecer', () => {
	let pedidas: CapaOtimizada[]
	let cargas: (() => void)[]
	let ociosos: (() => void)[]

	/** Um navegador de mentira: `load` e ocioso só disparam quando o teste manda. */
	const ambiente = (mudar: Partial<AmbienteDoAquecimento> = {}): AmbienteDoAquecimento => ({
		conexao: undefined,
		readyState: 'complete',
		aoCarregar: fn => {
			cargas.push(fn)
			return () => {
				cargas = cargas.filter(f => f !== fn)
			}
		},
		ocioso: fn => {
			ociosos.push(fn)
			return () => {
				ociosos = ociosos.filter(f => f !== fn)
			}
		},
		carregar: capa => {
			pedidas.push(capa)
		},
		...mudar,
	})
	const dispararCargas = () => {
		for (const fn of cargas.splice(0)) fn()
	}
	const dispararOciosos = () => {
		for (const fn of ociosos.splice(0)) fn()
	}
	const srcs = () => pedidas.map(p => p.src).sort()
	const todas = Object.keys(CAPA_DA_ROTA).map(r => capaDaRota(r as keyof typeof CAPA_DA_ROTA).src)

	beforeEach(() => {
		pedidas = []
		cargas = []
		ociosos = []
		esquecerCapasAquecidas()
	})

	it('pede o srcSet e o sizes da capa, não a foto crua', () => {
		aquecerCapas('/', ambiente())
		dispararOciosos()
		expect(pedidas).toEqual(capasParaAquecer('/'))
		for (const p of pedidas) expect(p.srcSet).toContain('/_next/image?url=')
	})

	it('pede cada foto das outras rotas uma vez, mesmo trocando de página várias vezes', () => {
		aquecerCapas('/', ambiente())
		dispararOciosos()
		aquecerCapas('/duvidas', ambiente())
		dispararOciosos()
		expect(srcs()).toEqual([...todas].sort())
	})

	it('com economia de dados ligada, não baixa nada adiantado', () => {
		aquecerCapas('/', ambiente({ conexao: { saveData: true, effectiveType: '4g' } }))
		dispararCargas()
		dispararOciosos()
		expect(pedidas).toEqual([])
	})

	for (const lenta of ['slow-2g', '2g', '3g']) {
		it(`em conexão ${lenta}, não baixa nada adiantado`, () => {
			aquecerCapas('/', ambiente({ conexao: { effectiveType: lenta } }))
			dispararCargas()
			dispararOciosos()
			expect(pedidas).toEqual([])
		})
	}

	it('em 4g sem economia de dados, aquece', () => {
		aquecerCapas('/', ambiente({ conexao: { saveData: false, effectiveType: '4g' } }))
		dispararOciosos()
		expect(pedidas).toHaveLength(3)
	})

	it('sem navigator.connection (Safari, Firefox), aquece', () => {
		aquecerCapas('/', ambiente({ conexao: undefined }))
		dispararOciosos()
		expect(pedidas).toHaveLength(3)
	})

	it('com a página já carregada (navegação pelo cliente), agenda direto, sem esperar o load', () => {
		aquecerCapas('/', ambiente({ readyState: 'complete' }))
		expect(cargas).toHaveLength(0)
		expect(ociosos).toHaveLength(1)
	})

	for (const readyState of ['loading', 'interactive'] as const) {
		it(`com a página em ${readyState}, espera o load para agendar`, () => {
			aquecerCapas('/', ambiente({ readyState }))
			expect(ociosos).toHaveLength(0)
			dispararOciosos()
			expect(pedidas).toEqual([])
			dispararCargas()
			dispararOciosos()
			expect(pedidas).toHaveLength(3)
		})
	}

	it('o load que nunca chega não marca nada: a troca de rota cancela e a próxima aquece tudo', () => {
		const cancelar = aquecerCapas('/', ambiente({ readyState: 'loading' }))
		cancelar()
		expect(cargas).toHaveLength(0)
		aquecerCapas('/colaboradores', ambiente({ readyState: 'loading' }))
		dispararCargas()
		dispararOciosos()
		expect(pedidas).toEqual(capasParaAquecer('/colaboradores'))
	})

	it('cancelado entre o load e o ocioso, não baixa nem marca', () => {
		const cancelar = aquecerCapas('/', ambiente({ readyState: 'loading' }))
		dispararCargas()
		cancelar()
		dispararOciosos()
		expect(pedidas).toEqual([])
		aquecerCapas('/', ambiente())
		dispararOciosos()
		expect(pedidas).toEqual(capasParaAquecer('/'))
	})

	it('dois agendamentos pendentes com fotos em comum não pedem a mesma foto duas vezes', () => {
		aquecerCapas('/', ambiente())
		aquecerCapas('/duvidas', ambiente())
		dispararOciosos()
		expect(srcs()).toEqual([...todas].sort())
	})

	it('com tudo aquecido, não agenda mais nada', () => {
		aquecerCapas('/', ambiente())
		aquecerCapas('/duvidas', ambiente())
		dispararOciosos()
		aquecerCapas('/colaboradores', ambiente({ readyState: 'loading' }))
		expect(cargas).toHaveLength(0)
		expect(ociosos).toHaveLength(0)
	})
})
