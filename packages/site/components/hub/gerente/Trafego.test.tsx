import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'
import { chamar, elementos, montarSemDom } from '@/lib/testes/semDom'
import type { TrafegoProps } from './Trafego'

mockarNavegacao({ pathname: '/dwhub/leads/trafego' })
const { Cheia, DadoVelho, MesVazio, SemMeta } = await import('./Trafego.stories')
const { Trafego } = await import('./Trafego')
const { ImagemDaCampanha } = await import('./ImagemDaCampanha')

const desenhar = (story: { args?: unknown }, mudancas: Partial<TrafegoProps> = {}) =>
	renderToStaticMarkup(<Trafego {...(story.args as TrafegoProps)} {...mudancas} />)
const texto = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const cheia = desenhar(Cheia)

/** Task 130.6: a aba Tráfego da Gerente. */
describe('hub · tráfego', () => {
	it('mostra os quatro números, com o detalhe', () => {
		const numeros = texto(cheia.match(/<dl class="dwhub-trafego-numeros"[\s\S]*?<\/dl>/)?.[0] ?? '')
		expect(numeros).toContain('Investido R$ 2.480 3 campanhas no ar')
		expect(numeros).toContain('Custo por lead R$ 19,08 130 leads de anúncio')
		expect(numeros).toContain('Custo por visita R$ 60,49 41 visitas')
		expect(numeros).toContain('Custo por contrato R$ 413,33 6 contratos')
	})

	it('a campanha tem o nome limpo, e o da Meta no title', () => {
		expect(cheia).toContain('title="[IA] [DW] [FORM] Use seu FGTS na entrada - 16/12/2026"')
		expect(texto(cheia)).toContain('Use seu FGTS na entrada')
		expect(texto(cheia)).toContain('sem contrato')
		expect(texto(cheia)).toContain('Visitas e contratos de quem chegou em dezembro, contados até hoje.')
	})

	it('os leads por dia têm os mesmos números em texto, e a legenda diz os totais', () => {
		const tabela = cheia.match(/<table class="dwhub-sr"[\s\S]*?<\/table>/)?.[0] ?? ''
		expect(tabela.match(/<tr/g)).toHaveLength(17)
		expect(texto(tabela)).toContain('4/12 4 6')
		expect(texto(cheia)).toContain('Duda, 58')
		expect(texto(cheia)).toContain('Página do anúncio, 72')
	})

	it('o dado em dia é uma linha; o velho e o que falta são aviso', () => {
		expect(cheia).toContain('Dados da Meta de 16/12, às 11:00.')
		expect(cheia).not.toContain('dwhub-aviso')
		expect(desenhar(DadoVelho)).toContain('dwhub-aviso')
		expect(desenhar(SemMeta)).toMatch(/dwhub-aviso[\s\S]*Ainda sem os dados da Meta/)
		expect(texto(desenhar(SemMeta))).toContain('Campanha não identificada')
	})

	it('mês vazio diz isso, sem gráfico de zeros', () => {
		const vazio = texto(desenhar(MesVazio))
		expect(vazio).toContain('Nenhuma campanha neste mês.')
		expect(vazio).toContain('Nenhum lead de anúncio neste mês.')
	})

	it('campanha da URL que não existe mais: o filtro continua à vista para tirar', () => {
		const html = desenhar(MesVazio, { campanha: { escolhida: '777777', opcoes: [] } })
		expect(html).toContain('Campanha escolhida')
		expect(texto(html)).toContain('Essa campanha não tem números neste mês.')
	})

	it('na falha, as abas e os filtros ficam', () => {
		const html = desenhar(Cheia, { dados: undefined, erro: new Error('caiu') })
		expect(html).toContain('Tentar de novo')
		expect(html).toContain('Todas as campanhas')
		expect(html).toMatch(/aria-current="page"[^>]*>Tráfego</)
	})
})

describe('ImagemDaCampanha', () => {
	it('a imagem que falha vira o ícone, e a nova é tentada', () => {
		const imagens = (arvore: Parameters<typeof elementos>[0]) =>
			elementos(arvore).filter(e => e.type === 'img')
		const montado = montarSemDom(ImagemDaCampanha, { src: 'https://meta.test/a.jpg' })
		expect(imagens(montado.arvore)).toHaveLength(1)
		chamar(imagens(montado.arvore)[0]?.props.onError)
		expect(imagens(montado.arvore)).toHaveLength(0)
		expect(renderToStaticMarkup(<ImagemDaCampanha src={null} />)).toContain('<svg')
	})
})
