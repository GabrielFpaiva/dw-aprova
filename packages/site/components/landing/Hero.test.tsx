import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { HOME } from '@/lib/home'
import { Hero, visibilidadeDoBotao } from './Hero'

const CSS = ['landing.css', 'movimento.css']
	.map(f => readFileSync(join(import.meta.dir, '..', '..', 'styles', f), 'utf8'))
	.join('\n')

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

	it('a foto é real, decorativa e a primeira a carregar', () => {
		const html = renderToStaticMarkup(<Hero movimento={false} />)
		const imgs = html.match(/<img[^>]*>/g) ?? []
		expect(imgs).toHaveLength(1)
		expect(imgs[0]).toContain('alt=""')
		expect(imgs[0]).toContain(HOME.hero.foto)
		expect(imgs[0]).toMatch(/fetchPriority="high"|fetchpriority="high"/)
		expect(html).not.toContain('/hero/')
	})

	it('sem movimento a marcação é o estado parado: sem recorte e sem deslocamento', () => {
		const html = renderToStaticMarkup(<Hero movimento={false} />)
		expect(html).toContain('data-movimento="nao"')
		expect(html).toContain('clip-path:none')
		expect(html).not.toContain('inset(')
		expect(html).not.toMatch(/translate|scale\((?!1\))/)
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
