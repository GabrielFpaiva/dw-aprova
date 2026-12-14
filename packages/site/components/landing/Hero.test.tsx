import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { APP } from '@/lib/app'
import { TAMANHOS_DO_HERO } from '@/lib/capas'
import { WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { FotoDeCapa } from './Capa'
import { Hero, visibilidadeDoBotao } from './Hero'

const CSS = ['landing.css', 'movimento.css']
	.map(f => readFileSync(join(import.meta.dir, '..', '..', 'styles', f), 'utf8'))
	.join('\n')

/**
 * Sem DOM no teste, o `useState` da `FotoDeCapa` roda num dispatcher de hooks mínimo que guarda o
 * estado de uma "renderização" a outra (o mesmo do `CardImovel.test.tsx`).
 */
function rodar<P, R>(componente: (props: P) => R) {
	const estados: unknown[] = []
	const internos = (
		React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }
	).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE
	return (props: P): R => {
		let i = 0
		const anterior = internos.H
		internos.H = {
			useState: (inicial: unknown) => {
				const k = i++
				if (!(k in estados)) estados[k] = inicial
				return [
					estados[k],
					(v: unknown) => {
						estados[k] = v
					},
				]
			},
		}
		try {
			return componente(props)
		} finally {
			internos.H = anterior
		}
	}
}

describe('Hero', () => {
	it('o título é o h1 que nomeia a seção, com a frase inteira para o leitor de tela', () => {
		const html = renderToStaticMarkup(<Hero />)
		expect(html).toContain('aria-labelledby="hero-titulo"')
		expect(html).toMatch(/<h1[^>]*id="hero-titulo"/)
		const frase = `${HOME.hero.titulo.forte} ${HOME.hero.titulo.suave}`
		expect(html).toContain(`<span class="so-leitor">${frase}</span>`)
	})

	it('as palavras partidas do título ficam fora da árvore de acessibilidade', () => {
		const html = renderToStaticMarkup(<Hero />)
		expect(html).toMatch(/<span class="lp-forte" aria-hidden="true">/)
		expect(html).toMatch(/<span class="lp-suave" aria-hidden="true">/)
	})

	it('a foto é real, decorativa e a primeira a carregar; as telas do app vêm depois, descritas', () => {
		const html = renderToStaticMarkup(<Hero movimento={false} />)
		const imgs = html.match(/<img[^>]*>/g) ?? []
		const prioridade = /fetchPriority="high"|fetchpriority="high"/i
		expect(imgs[0]).toContain('alt=""')
		expect(imgs[0]).toMatch(prioridade)
		expect(html).not.toContain('/hero/')
		const telas = imgs.slice(1)
		expect(telas).toHaveLength(2)
		for (const tela of telas) {
			expect(tela).toContain(encodeURIComponent('/telas-do-app/'))
			expect(tela).toMatch(/alt="[^"]{20,}"/)
			expect(tela).not.toMatch(prioridade)
		}
	})

	it('a ação principal é baixar o app, e o WhatsApp vem como segunda; nenhum botão anda atrás do cursor', () => {
		const html = renderToStaticMarkup(<Hero movimento={false} />)
		const acoes = html.match(/<div class="lp-hero-acoes"[\s\S]*?<\/div>/)?.[0] ?? ''
		expect(acoes.indexOf('href="#baixar"')).toBeGreaterThan(-1)
		expect(acoes.indexOf('href="#baixar"')).toBeLessThan(acoes.indexOf(`href="${WHATSAPP}"`))
		expect(acoes).toContain(APP.botao)
		expect(html).not.toContain('mv-magnetico')
		expect(acoes).not.toContain('mv-sobe-carga')
	})

	it('a foto sai pelo otimizador, com o srcSet de tela cheia e o preload', () => {
		const html = renderToStaticMarkup(<Hero movimento={false} />)
		const img = html.match(/<img[^>]*>/)?.[0] ?? ''
		const otimizada = `/_next/image?url=${encodeURIComponent(HOME.hero.foto)}`
		expect(img).toContain(`src="${otimizada}&amp;w=`)
		expect(img).toMatch(/srcSet="[^"]*\/_next\/image\?url=[^"]* \d+w,/i)
		expect(img).toContain(`sizes="${TAMANHOS_DO_HERO}"`)
		expect(img).not.toContain(`src="${HOME.hero.foto}"`)
		// o `preload` do next/image vira `ReactDOM.preload`, com o mesmo srcSet
		expect(html).toMatch(/<link rel="preload"[^>]*imageSrcSet="[^"]*\/_next\/image\?url=/i)
	})

	it('sem movimento a marcação é o estado parado: sem recorte e sem deslocamento', () => {
		const html = renderToStaticMarkup(<Hero movimento={false} />)
		expect(html).toContain('data-movimento="nao"')
		expect(html).toContain('clip-path:none')
		expect(html).not.toContain('inset(')
		expect(html).not.toMatch(/translate|scale\((?!1\))/)
	})

	it('com o otimizador fora do ar, a foto troca uma vez para a crua; um src novo volta a tentar', () => {
		const render = rodar(FotoDeCapa)
		type Img = React.ReactElement<{ src: string; unoptimized?: boolean; onError?: () => void }>
		const antes = render({ src: HOME.hero.foto }) as Img
		expect(antes.props.unoptimized).toBe(false)
		antes.props.onError?.()
		const depois = render({ src: HOME.hero.foto }) as Img
		expect(depois.props).toMatchObject({ src: HOME.hero.foto, unoptimized: true })
		// uma vez só: o erro da crua não muda nada
		depois.props.onError?.()
		expect((render({ src: HOME.hero.foto }) as Img).props.unoptimized).toBe(true)
		// o passo seguinte do /como-funciona é outra foto: tenta o otimizador de novo
		expect((render({ src: '/empreendimentos/passo-2.jpg' }) as Img).props.unoptimized).toBe(false)
	})

	it('o botão sai do foco e do clique quando o texto some', () => {
		expect(visibilidadeDoBotao(1)).toBe('visible')
		expect(visibilidadeDoBotao(0.01)).toBe('visible')
		expect(visibilidadeDoBotao(0.0099)).toBe('hidden')
		expect(visibilidadeDoBotao(0)).toBe('hidden')
	})

	it('nada prende a rolagem: o hero tem uma tela de altura', () => {
		const regra = CSS.match(/\n\.lp-hero \{([\s\S]*?)\}/)?.[1] ?? ''
		expect(regra).toMatch(/height: 100svh;/)
		expect(CSS).not.toMatch(/position: sticky/)
	})

	// o estado inicial da abertura (recorte, máscara) só existe debaixo da `js-motion`: sem ela,
	// que o movimento reduzido e o `?motion=0` não ganham, a página já é o estado final
	it('toda animação de abertura e todo estado escondido dependem da html.js-motion', () => {
		const regras =
			CSS.match(
				/[^{}]+\{[^{}]*(?:animation|translate: 0 115%|clip-path: inset\(100%|opacity: 0;)[^{}]*\}/g,
			) ?? []
		const seletores = regras
			.filter(r => !r.includes('animation: none'))
			.map(r => r.split('{')[0].trim())
			.filter(s => s && !s.startsWith('@') && !/^(from|to|\d+%)$/.test(s))
			.filter(s => /mv-|lp-hero|lp-grade\[data-mv\]|lp-casa > \.lp-barra/.test(s))
		expect(seletores.length).toBeGreaterThan(5)
		for (const s of seletores) expect(s, s).toMatch(/html\.js-motion|\.troca-rota\[data-entrada\]/)
	})
})
