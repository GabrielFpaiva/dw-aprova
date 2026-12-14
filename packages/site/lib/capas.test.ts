import { beforeEach, describe, expect, it } from 'bun:test'
import { createRequire } from 'node:module'
import { imageConfigDefault } from 'next/dist/shared/lib/image-config'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Contato from '@/app/(marketing)/contato/page'
import { CapaColaboradores } from '@/components/colaboradores/CapaColaboradores'
import { CapaComoFunciona } from '@/components/como-funciona/Storytelling'
import { CapaDuvidas } from '@/components/duvidas/Duvidas'
import { Hero } from '@/components/landing/Hero'
import { configDoSite } from '@/next.config'
import {
	type AmbienteDoAquecimento,
	aquecerCapas,
	CAPA_DA_ROTA,
	type CapaOtimizada,
	capaDaRota,
	capasParaAquecer,
	DIMENSOES_DAS_FOTOS,
	esquecerCapasAquecidas,
	TAMANHOS_DO_HERO,
	tamanhosDaFoto,
} from './capas'
import { COMO_FUNCIONA, IMAGENS_CAPA, NAVEGACAO } from './conteudo'
import { MIDIA_COLABORADORES } from './corretores'
import { MIDIA_DUVIDAS } from './duvidas'
import { HOME } from './home'

/** O `image-size` que o Next traz compilado lê o cabeçalho do JPEG; o pacote não traz os tipos. */
const { imageSize } = createRequire(import.meta.url)('next/dist/compiled/image-size') as {
	imageSize: (caminho: string) => { width?: number; height?: number }
}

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

	it('o hero aquecido pelas outras rotas pede o mesmo sizes que o hero desenhado', () => {
		expect(capaDaRota('/').sizes).toBe(TAMANHOS_DO_HERO)
	})

	it('a capa sai pelo otimizador, com o srcSet de tela cheia', () => {
		const capa = capaDaRota('/colaboradores')
		const otimizada = `/_next/image?url=${encodeURIComponent(MIDIA_COLABORADORES)}`
		expect(capa.src).toStartWith(otimizada)
		expect(capa.sizes).toBe(tamanhosDaFoto(MIDIA_COLABORADORES, 'capa'))
		const candidatos = capa.srcSet.split(', ')
		// o ` 100vw` do `sizes` faz o Next tirar do srcSet os candidatos menores que 640 w: sobram os
		// `deviceSizes`. Fora do build eles são os do padrão do Next; no build, os do `next.config.ts`
		// (até 2560 w, `next.config.test.ts`)
		expect(candidatos.map(c => Number(/ (\d+)w$/.exec(c)?.[1]))).toEqual(imageConfigDefault.deviceSizes)
		for (const c of candidatos)
			expect(c).toMatch(new RegExp(`^${otimizada.replace(/[?]/g, '\\?')}&w=\\d+&q=\\d+ \\d+w$`))
	})

	it('a largura e a altura de cada foto de capa são as do arquivo', () => {
		for (const [foto, { largura, altura }] of Object.entries(DIMENSOES_DAS_FOTOS)) {
			const { width, height } = imageSize(`public${foto}`)
			expect({ foto, width, height }).toEqual({ foto, width: largura, height: altura })
		}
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

/** O `srcset` e o `sizes` da única `img` de capa que o componente desenha (as telas do app no hero da home não são
 * capa: ficam de fora). */
function imagemDesenhada(elemento: ReactElement): { srcSet: string; sizes: string } {
	const html = renderToStaticMarkup(elemento)
	const imgs = (html.match(/<img[^>]*>/g) ?? []).filter(
		i => !i.includes(encodeURIComponent('/telas-do-app/')),
	)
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

/** O `srcset` e o `sizes` da `img` de uma foto (o /contato desenha também o selo). Liga a captura,
 * que deixa o /contato em 404 por padrão. */
function imagemDaFoto(elemento: ReactElement, foto: string): { srcSet: string; sizes: string } {
	const original = process.env.CAPTURA_LIGADA
	process.env.CAPTURA_LIGADA = 'true'
	try {
		const imgs = renderToStaticMarkup(elemento).match(/<img[^>]*>/g) ?? []
		const img = imgs.find(i => i.includes(encodeURIComponent(foto))) ?? ''
		const atributo = (nome: string) =>
			img.match(new RegExp(` ${nome}="([^"]*)"`, 'i'))?.[1]?.replaceAll('&amp;', '&') ?? ''
		return { srcSet: atributo('srcSet'), sizes: atributo('sizes') }
	} finally {
		if (original === undefined) delete process.env.CAPTURA_LIGADA
		else process.env.CAPTURA_LIGADA = original
	}
}

/** Uma tela de celular: largura e altura em px CSS, e a densidade (px do aparelho por px CSS). */
interface Tela {
	vw: number
	vh: number
	dpr: number
}

/** Uma condição de mídia do `sizes`, das que as capas usam. */
function condicaoVale(condicao: string, { vw, vh, dpr }: Tela): boolean {
	const [nome, valor = ''] = condicao.split(':').map(parte => parte.trim())
	if (nome === 'max-width') return vw <= Number.parseFloat(valor)
	if (nome === 'min-height') return vh >= Number.parseFloat(valor)
	if (nome === 'min-resolution') return dpr >= Number.parseFloat(valor)
	if (nome === 'max-aspect-ratio') {
		const [a = 0, b = 1] = valor.split('/').map(Number)
		return vw / vh <= a / b
	}
	throw new Error(`condição que o teste não sabe ler: ${condicao}`)
}

/** `Npx`, `Nvw` ou `calc(100vh * a / b * z)`, em px CSS. */
function larguraDoValor(valor: string, { vw, vh }: Tela): number {
	if (valor.endsWith('px')) return Number.parseFloat(valor)
	if (valor.endsWith('vw')) return (Number.parseFloat(valor) * vw) / 100
	const conta = /^calc\((.+)\)$/.exec(valor)?.[1]
	if (!conta) throw new Error(`valor que o teste não sabe ler: ${valor}`)
	const termos = conta.split(/\s+/)
	const numero = (termo: string) =>
		termo.endsWith('vh') ? (Number.parseFloat(termo) * vh) / 100 : Number.parseFloat(termo)
	let total = numero(termos[0] ?? '')
	for (let i = 1; i < termos.length; i += 2) {
		const n = numero(termos[i + 1] ?? '')
		total = termos[i] === '/' ? total / n : total * n
	}
	return total
}

/** A largura que o navegador tira do `sizes`: a primeira entrada cujas condições valem. */
function larguraDoSizes(sizes: string, tela: Tela): number {
	for (const entrada of sizes.split(/,\s*(?![^()]*\))/)) {
		const condicoes = [...entrada.matchAll(/\(([a-z-]+:[^)]*)\)/g)].map(m => m[1] ?? '')
		const valor = entrada.replace(/\([a-z-]+:[^)]*\)|\band\b/g, '').trim()
		if (condicoes.every(c => condicaoVale(c, tela))) return larguraDoValor(valor, tela)
	}
	throw new Error('sizes sem entrada que valha')
}

/** Os `deviceSizes` do build: o teste roda fora dele, com os do padrão do Next. */
const DEVICE_SIZES_DO_BUILD = configDoSite(undefined).images?.deviceSizes ?? []

/** O candidato que o navegador pede: o menor `w` que cobre a largura × densidade (conferido no
 * WebKit e no Chromium em 22/10), entre os que o build gera. O `100vw` do `sizes` põe no `srcSet`
 * todos os `deviceSizes`, os do padrão aqui e os do `next.config.ts` no build: troca uns pelos outros
 * (filtrar pelo maior do build deixaria o 2048 w do padrão, que o build não gera, e tiraria o 2560 w). */
function candidatoEscolhido(srcSet: string, largura: number): number {
	const ws = srcSet.split(', ').map(c => Number(/ (\d+)w$/.exec(c)?.[1]))
	const padrao = imageConfigDefault.deviceSizes
	if (!padrao.every(w => ws.includes(w))) throw new Error(`srcSet sem os deviceSizes do padrão: ${srcSet}`)
	const doBuild = [...ws.filter(w => !padrao.includes(w)), ...DEVICE_SIZES_DO_BUILD].sort((a, b) => a - b)
	return doBuild.find(w => w >= largura) ?? Math.max(...doBuild)
}

/**
 * A caixa de cada capa no celular (o CSS, à mão): `.lp-hero` tem `100svh` com piso de 600 px; a
 * `.lp-capa` abaixo de 820 px tem `min(100svh, 700px)` com piso de 560 px; a `.story-hero` do
 * /contato tem `100dvh` de piso. A foto é `fill` + `object-fit: cover`: numa caixa mais estreita
 * que a foto, ela é desenhada com a altura da caixa × a proporção da foto, mais larga que a tela.
 * `ampliacao` é a maior escala que a foto chega a ter na tela: o `mv-zoom` da abertura (1,15) no
 * hero e nas capas; o ken burns (até 1,1, e fica lá) no /contato.
 */
const CAIXAS = {
	hero: { altura: (t: Tela) => Math.max(t.vh, 600), ampliacao: 1.15 },
	capa: { altura: (t: Tela) => Math.min(Math.max(t.vh, 560), 700), ampliacao: 1.15 },
	contato: { altura: (t: Tela) => t.vh, ampliacao: 1.1 },
}

describe('capas · a foto no celular não fica mais borrada que a crua (achado da revisão de 22/10)', () => {
	const telas: [string, Tela][] = [
		['iPhone 390×844 a 3x', { vw: 390, vh: 844, dpr: 3 }],
		['Android 412×915 a 2,625x', { vw: 412, vh: 915, dpr: 2.625 }],
		['Android 360×800 a 2x', { vw: 360, vh: 800, dpr: 2 }],
		['390×844 a 2x', { vw: 390, vh: 844, dpr: 2 }],
	]
	const sitios: [string, keyof typeof CAIXAS, string, () => ReactElement][] = [
		[
			'/ (hero)',
			'hero',
			CAPA_DA_ROTA['/'],
			() => createElement<{ movimento?: boolean }>(Hero, { movimento: false }),
		],
		['/duvidas', 'capa', MIDIA_DUVIDAS, () => createElement(CapaDuvidas)],
		['/colaboradores', 'capa', MIDIA_COLABORADORES, () => createElement(CapaColaboradores)],
		['/como-funciona', 'capa', COMO_FUNCIONA.midia.abertura, () => createElement(CapaComoFunciona)],
		['/contato', 'contato', IMAGENS_CAPA[1], () => createElement(Contato)],
	]
	for (const [sitio, caixa, foto, elemento] of sitios) {
		for (const [nome, tela] of telas) {
			if (caixa === 'hero') {
				// F-8 (decisão interina do consultor, contestável pelo P.O.): com a foto inteira a home do
				// celular foi a 3,9 s de LCP (meta 2,5), e o hero no celular tem teto no 828 w (93 KB) nas
				// densidades 2 e 3, mais borrado que a crua. Fica até a pendência `106-landing-meta-celular`.
				it(`${sitio} · ${nome}: pede o 828 w, o teto do hero no celular (F-8)`, () => {
					const { srcSet, sizes } = imagemDaFoto(elemento(), foto)
					expect(candidatoEscolhido(srcSet, larguraDoSizes(sizes, tela) * tela.dpr)).toBe(828)
				})
				continue
			}
			it(`${sitio} · ${nome}: no quadro ampliado, ao menos 2 px de imagem por px CSS, ou o que a foto inteira dá`, () => {
				const { srcSet, sizes } = imagemDaFoto(elemento(), foto)
				const { width: largura = 0, height: altura = 1 } = imageSize(`public${foto}`)
				const { altura: alturaDaCaixa, ampliacao } = CAIXAS[caixa]
				const quadro = Math.max(tela.vw, (alturaDaCaixa(tela) * largura) / altura) * ampliacao
				const pedido = candidatoEscolhido(srcSet, larguraDoSizes(sizes, tela) * tela.dpr)
				// o otimizador não amplia: o candidato maior que a foto entrega a foto inteira
				const densidade = Math.min(pedido, largura) / quadro
				// a foto de 1440 px nem sempre dá 2 no quadro: aí a meta é a da crua (a foto inteira)
				const meta = Math.min(2, largura / quadro)
				expect(densidade).toBeGreaterThanOrEqual(meta - 0.005)
			})
		}
	}
})

describe('capas · o hero no desktop não estica a foto (fotos ampliadas de 27/10)', () => {
	// No quadro parado: na tela mais larga que a foto o `sizes` é `100vw`, sem o zoom de 1,15, que só
	// dura os 1,6 s da abertura. A foto de 1440 px dava 0,75 px de foto por px CSS a 1920×1080 e 1 no
	// retina de 1440×900: esticada no desktop comum e mole no retina.
	const telas: [string, Tela, number][] = [
		['1440×900 a 2x', { vw: 1440, vh: 900, dpr: 2 }, 1.5],
		['1920×1080 a 1x', { vw: 1920, vh: 1080, dpr: 1 }, 1],
		['1280×800 a 2x', { vw: 1280, vh: 800, dpr: 2 }, 1.5],
	]
	for (const [nome, tela, meta] of telas) {
		it(`${nome}: ao menos ${meta} px de foto por px CSS no quadro parado`, () => {
			const foto = CAPA_DA_ROTA['/']
			const { srcSet, sizes } = imagemDaFoto(
				createElement<{ movimento?: boolean }>(Hero, { movimento: false }),
				foto,
			)
			const { width: largura = 0, height: altura = 1 } = imageSize(`public${foto}`)
			const quadro = Math.max(tela.vw, (CAIXAS.hero.altura(tela) * largura) / altura)
			const pedido = candidatoEscolhido(srcSet, larguraDoSizes(sizes, tela) * tela.dpr)
			expect(Math.min(pedido, largura) / quadro).toBeGreaterThanOrEqual(meta)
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
