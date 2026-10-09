import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/notificacoes', useRouter: () => ({}) }))
const stories = await import('./Notificacoes.stories')
const { Notificacoes } = await import('./Notificacoes')

type Props = ComponentProps<typeof Notificacoes>
const padrao = stories.Padrao.args as Props
const todas = stories.Todas.args as Props
const html = (props: Props) => renderToStaticMarkup(<Notificacoes {...props} />)

/** G02 · a central de notificações (task 23). */
describe('hub · G02 a central de notificações', () => {
	it('as abas contam as não lidas e o total', () => {
		const tela = html(padrao)
		expect(tela).toContain('Não lidas  3')
		expect(tela).toContain('Todas  12')
	})

	it('cada aviso com tela leva a ela', () => {
		const tela = html(padrao)
		expect(tela).toContain('href="/dwhub/leads"')
		expect(tela).toContain('Lead enviado a você · aceite em 5 minutos')
		expect(tela).toContain('agora')
	})

	it('o não lido diz que não foi lido e oferece "Marcar como lida"', () => {
		const tela = html({ ...padrao, itens: padrao.itens.slice(0, 1) })
		expect(tela).toContain('Não lida')
		expect(tela).toContain('Marcar como lida')
	})

	it('o lido não oferece "Marcar como lida"', () => {
		const lida = todas.itens.find(item => item.lida) as Props['itens'][number]
		const tela = html({ ...todas, itens: [lida] })
		expect(tela).not.toContain('Marcar como lida')
		expect(tela).toContain('data-lida="true"')
	})

	/** O aviso sem tela para o papel (o LGPD do correspondente): só se marca como lido. */
	it('o aviso sem destino não é link', () => {
		const semDestino = { ...padrao.itens[0], id: 'x', href: null } as Props['itens'][number]
		const tela = html({ ...padrao, itens: [semDestino] })
		expect(tela).not.toContain('<a class="dwhub-notificacao-abrir"')
		expect(tela).toContain('Marcar como lida')
	})

	it('"Marcar todas como lidas" só liga com não lidas', () => {
		expect(html(padrao)).toMatch(
			/<button[^>]*data-variante="secundario"(?![^>]*disabled)[^>]*>.*Marcar todas como lidas/,
		)
		expect(html({ ...padrao, contagem: { total: 12, naoLidas: 0 } })).toMatch(
			/<button[^>]*disabled[^>]*>.*Marcar todas como lidas/,
		)
	})

	it('"Ver mais" só quando há mais na aba', () => {
		expect(html(padrao)).not.toContain('Ver mais')
		expect(html(todas)).toContain('Ver mais')
	})

	it('a caixa vazia diz que não há nada, em cada aba', () => {
		expect(html({ ...padrao, itens: [] })).toContain('Nenhuma notificação não lida. As lidas ficam em Todas.')
		expect(html({ ...padrao, aba: 'todas', itens: [] })).toContain('Nenhuma notificação ainda.')
	})

	/** Review da #227: a G02 fica fora do menu, e as telas fora dele não destacam nenhuma área. */
	it('a navbar não marca área nenhuma como a tela atual', () => {
		expect(html(padrao)).not.toContain('aria-current="page"')
	})

	it('o erro de uma ação aparece para quem clicou', () => {
		expect(html({ ...padrao, erro: 'Não foi possível marcar agora. Tente de novo.' })).toContain(
			'role="alert"',
		)
	})
})
