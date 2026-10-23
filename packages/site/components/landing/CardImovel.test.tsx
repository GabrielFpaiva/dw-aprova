import { describe, expect, it } from 'bun:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { formatarReais, IMOVEIS } from '@/lib/conteudo'
import { imagensLiberadas } from '@/lib/imagensLiberadas'
import { CardImovel, FotoDoCard } from './CardImovel'

/**
 * Sem DOM no teste (nem `happy-dom` nem testing-library no repo), o estado do `FotoDoCard` roda num
 * dispatcher de hooks mínimo: `useState` guardado num array, que sobrevive de uma "renderização" a outra.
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

describe('CardImovel', () => {
	it('sem parcela não mostra valor nenhum', () => {
		const html = renderToStaticMarkup(<CardImovel imovel={{ ...IMOVEIS[0], parcela: null }} />)
		expect(html).not.toContain('R$')
		expect(html).toContain(IMOVEIS[0].nome)
	})

	it('com parcela mostra o valor mensal, nunca o total', () => {
		const imovel = IMOVEIS[0]
		const html = renderToStaticMarkup(<CardImovel imovel={imovel} />)
		// o único valor do card é a parcela, seguida do "/mês"
		const valores = html.match(/R\$\s?[\d.]+/g) ?? []
		expect(valores).toHaveLength(1)
		expect(html).toContain(`${formatarReais(imovel.parcela ?? 0)}</b><span class="parcela-mes">/mês</span>`)
	})

	it('a foto é uma img (next/image fill) dentro do .imovel-foto, sem background-image', () => {
		const html = renderToStaticMarkup(<CardImovel imovel={IMOVEIS[0]} />)
		expect(html).toMatch(/<div class="imovel-foto"><img [^>]*class="imovel-foto-img"/)
		expect(html).toContain('data-nimg="fill"')
		expect(html).not.toContain('background-image')
	})

	it('foto local sai pelo otimizador, com `sizes` pela largura do card', () => {
		const html = renderToStaticMarkup(<CardImovel imovel={IMOVEIS[0]} />)
		expect(html).toContain('src="/_next/image?url=%2Fempreendimentos%2F')
		expect(html).toContain('sizes="(max-width: 819px) calc(100vw - 32px)')
		expect(html).toContain('358px')
	})

	// medido em 22/10 (celular, 1,6 Mbps): a foto do card dividia a banda com a do hero, o LCP
	it('a foto do card fica para depois do hero: prioridade baixa e carga sob demanda', () => {
		const img = renderToStaticMarkup(<CardImovel imovel={IMOVEIS[0]} />).match(/<img[^>]*>/)?.[0] ?? ''
		expect(img).toMatch(/fetchPriority="low"/i)
		expect(img).toContain('loading="lazy"')
	})

	it('foto de outro domínio sai crua, sem erro e sem passar pelo otimizador', () => {
		const foto = 'https://exemplo.com/a.jpg'
		const html = renderToStaticMarkup(<CardImovel imovel={{ ...IMOVEIS[0], foto }} />)
		expect(html).toContain(`src="${foto}"`)
		expect(html).not.toContain('/_next/image')
	})

	it('o bucket do host liberado vai pelo otimizador; outro projeto e lista vazia, crus', () => {
		const liberadas = imagensLiberadas('https://abc.supabase.co')
		const caminho = '/storage/v1/object/public/empreendimentos/a.jpg'
		const dele = renderToStaticMarkup(
			<FotoDoCard foto={`https://abc.supabase.co${caminho}`} liberadas={liberadas} />,
		)
		expect(dele).toContain('src="/_next/image?url=https%3A%2F%2Fabc.supabase.co')
		const outro = renderToStaticMarkup(
			<FotoDoCard foto={`https://xyz.supabase.co${caminho}`} liberadas={liberadas} />,
		)
		expect(outro).toContain(`src="https://xyz.supabase.co${caminho}"`)
		const vazia = renderToStaticMarkup(
			<FotoDoCard foto={`https://abc.supabase.co${caminho}`} liberadas={[]} />,
		)
		expect(vazia).not.toContain('/_next/image')
	})
})

describe('FotoDoCard · C-F10', () => {
	it('onError troca para a foto crua, uma vez, e continua crua', () => {
		const foto = '/empreendimentos/imovel-fachada-topo.jpg'
		const render = rodar(FotoDoCard)
		const antes = render({ foto }) as React.ReactElement<{
			src: string
			unoptimized?: boolean
			onError?: () => void
		}>
		expect(antes.props.unoptimized).toBeFalsy()
		antes.props.onError?.()
		const depois = render({ foto }) as typeof antes
		expect(depois.props.unoptimized).toBe(true)
		expect(depois.props.src).toBe(foto)
		// uma vez só: um segundo erro da crua não muda nada
		depois.props.onError?.()
		const fim = render({ foto }) as typeof antes
		expect(fim.props.unoptimized).toBe(true)
		expect(fim.props.src).toBe(foto)
	})

	it('a foto que já nasce crua segue crua depois do erro', () => {
		const foto = 'https://exemplo.com/a.jpg'
		const render = rodar(FotoDoCard)
		const antes = render({ foto }) as React.ReactElement<{ unoptimized?: boolean; onError?: () => void }>
		expect(antes.props.unoptimized).toBe(true)
		antes.props.onError?.()
		expect((render({ foto }) as typeof antes).props.unoptimized).toBe(true)
	})
})
