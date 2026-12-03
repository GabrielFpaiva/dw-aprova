import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/notificacoes' })
const stories = await import('./Notificacoes.stories')
const { Notificacoes } = await import('./Notificacoes')

type Props = ComponentProps<typeof Notificacoes>
const padrao = stories.Padrao.args as Props
const todas = stories.Todas.args as Props
const filtrada = stories.Filtrada.args as Props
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

	it('o não lido diz que não foi lido', () => {
		const tela = html({ ...padrao, itens: padrao.itens.slice(0, 1) })
		expect(tela).toContain('Não lida')
	})

	/** Decisão 9 (20/10): o único "marcar" da tela é o botão do cabeçalho; o clique no aviso marca no caminho. */
	it('nenhuma linha oferece "Marcar como lida"', () => {
		expect(html(padrao)).not.toContain('Marcar como lida')
		expect(html(todas)).not.toContain('Marcar como lida')
		expect(html(todas)).toContain('data-lida="true"')
	})

	/** Decisão 9: o aviso sem destino e não lido é um botão que só marca como lido; lido, não é clicável. */
	it('o aviso sem destino marca como lido no clique, e lido não é clicável', () => {
		const semDestino = { ...padrao.itens[0], id: 'x', href: null } as Props['itens'][number]
		const naoLida = html({ ...padrao, itens: [semDestino] })
		expect(naoLida).not.toContain('<a class="dwhub-notificacao-abrir"')
		expect(naoLida).toContain('<button type="button" class="dwhub-notificacao-abrir"')
		expect(naoLida).toContain(', marcar como lida')
		const lida = html({ ...padrao, itens: [{ ...semDestino, lida: true }] })
		expect(lida).not.toContain('<button type="button" class="dwhub-notificacao-abrir"')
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

	/** Filtros de 20/10: a barra de seletores, o botão que segue o filtro e o vazio que diz o filtro. */
	it('sem seletores, sem barra de filtros', () => {
		expect(html(padrao)).not.toContain('dwhub-filtros')
	})

	it('cada seletor diz o que está escolhido', () => {
		const tela = html(filtrada)
		// escolhido ganha o ", filtro ligado" (125-A, D-5); o "todos" fica sem ele
		expect(tela).toContain('aria-label="Filtrar por assunto: Documentos, filtro ligado"')
		expect(tela).toContain('aria-label="Filtrar por tipo: Todos os tipos"')
		expect(tela).toContain('aria-label="Filtrar por quem age: Correspondente, filtro ligado"')
	})

	it('com filtro, o botão marca só o que o filtro mostra, e desliga sem não lida nele', () => {
		// a âncora no `data-variante` do botão do cabeçalho: sem ela, outro botão da página satisfaria o regex
		expect(html(filtrada)).toMatch(
			/<button[^>]*data-variante="secundario"(?![^>]*disabled)[^>]*>.*Marcar estas como lidas/,
		)
		expect(html({ ...filtrada, naoLidasNoFiltro: 0 })).toMatch(
			/<button[^>]*data-variante="secundario"[^>]*disabled[^>]*>.*Marcar estas como lidas/,
		)
		// a API antiga marcaria todas: desligado
		expect(html({ ...filtrada, naoLidasNoFiltro: null })).toMatch(
			/<button[^>]*data-variante="secundario"[^>]*disabled[^>]*>.*Marcar estas como lidas/,
		)
	})

	/** #134: no meio da própria ação o andamento é o `carregando`; o `disabled` nativo tiraria o foco do botão. */
	it('com filtro, relendo no meio de "marcar estas": o botão não leva `disabled`, só o `carregando`', () => {
		const tela = html({ ...filtrada, recarregando: true, marcandoTodas: true })
		const botao = tela.match(/<button[^>]*data-variante="secundario"[^>]*>/)?.[0] ?? ''
		expect(botao).not.toBe('')
		expect(botao).not.toMatch(/\sdisabled/)
		expect(botao).toMatch(/aria-busy="true"/)
		expect(botao).toMatch(/aria-disabled="true"/)
	})

	/** C-17: com a lista do recorte anterior à vista, o botão não marca os tipos do novo. */
	it('com filtro, o botão desliga enquanto a leitura do recorte novo chega', () => {
		expect(html({ ...filtrada, recarregando: true })).toMatch(
			/<button[^>]*data-variante="secundario"[^>]*disabled[^>]*>.*Marcar estas como lidas/,
		)
	})

	it('o vazio do filtro diz o filtro', () => {
		expect(html({ ...filtrada, itens: [] })).toContain(
			'Nenhuma notificação não lida em &quot;Documentos&quot; para o correspondente.',
		)
	})
})
