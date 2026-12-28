import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'
import { chamar, clicar, doTipo, elementos, montarSemDom } from '@/lib/testes/semDom'
import { Botao } from '../Botao'
import type { EsteiraProps as Props } from './Esteira'

mockarNavegacao({ pathname: '/dwhub/leads' })
const { Cheia, ComTrafego, Vazia, SemResultado } = await import('./Esteira.stories')
const { Cartao, ColunaNaTela, Esteira, EtapasNaTela } = await import('./Esteira')
const { AbasDeLeads } = await import('./AbasDeLeads')

const props = Cheia.args as Props
const desenhar = (mudancas: Partial<Props> = {}) => renderToStaticMarkup(<Esteira {...props} {...mudancas} />)
const html = desenhar()

/** Cada coluna da tela, do título ao "mais N". */
const colunas = (markup: string) =>
	[...markup.matchAll(/<section class="dwhub-esteira-coluna"[\s\S]*?<\/section>/g)].map(m => m[0])
const cartoes = (markup: string) =>
	[...markup.matchAll(/<li class="dwhub-esteira-cartao"[\s\S]*?<\/li>/g)].map(m => m[0])
const texto = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

/** Task 130.1: a esteira de leads da Gerente. */
describe('hub · esteira de leads', () => {
	it('mostra as seis colunas com o número e o total do mês', () => {
		expect(colunas(html).map(c => texto(c.match(/<h2[\s\S]*?<\/p>/)?.[0] ?? '').trim())).toEqual([
			'Duda 9 142 conversas no mês',
			'Triagem 7 148 leads no mês',
			'Corretor 18 110 leads no mês',
			'Visita 11 47 visitas no mês',
			'Crédito 14 26 processos no mês',
			'Contrato 8 assinados no mês',
		])
	})

	it('a barra tem as seis etapas com o número, e só a escolhida é a atual', () => {
		const barra = desenhar({ etapa: 'VISITA' }).match(
			/<nav[^>]*aria-label="Etapa à vista"[\s\S]*?<\/nav>/,
		)?.[0]
		const botoes = (barra ?? '').match(/<button[\s\S]*?<\/button>/g) ?? []
		expect(botoes.map(b => texto(b).trim())).toEqual([
			'Duda 9',
			'Triagem 7',
			'Corretor 18',
			'Visita 11',
			'Crédito 14',
			'Contrato 8',
		])
		expect(botoes.map(b => b.includes('aria-current="true"'))).toEqual([
			false,
			false,
			false,
			true,
			false,
			false,
		])
	})

	it('só a coluna da etapa escolhida é marcada', () => {
		const marcadas = colunas(desenhar({ etapa: 'CREDITO' })).filter(c =>
			/^<section[^>]*data-escolhida/.test(c),
		)
		expect(marcadas).toHaveLength(1)
		expect(marcadas[0]).toContain('aria-label="Crédito"')
	})

	it('clicar numa etapa a pede', () => {
		const pedidas: string[] = []
		const { arvore } = montarSemDom(EtapasNaTela, {
			etapa: 'TRIAGEM',
			colunas: props.colunas,
			aoTrocar: coluna => pedidas.push(coluna),
		})
		for (const botao of elementos(arvore).filter(e => e.type === 'button')) clicar(botao)
		expect(pedidas).toEqual(['DUDA', 'TRIAGEM', 'CORRETOR', 'VISITA', 'CREDITO', 'CONTRATO'])
	})

	it('sem leitura não há barra, mas o filtro ativo se limpa também na falha', () => {
		const { colunas: _, contratosNoMes: __, meta: ___, parados: ____, ...moldura } = props
		const falha = (filtroAtivo: boolean) =>
			renderToStaticMarkup(<Esteira {...moldura} filtroAtivo={filtroAtivo} erro={new Error('caiu')} />)
		expect(falha(true)).toMatch(/Filtro ativo[\s\S]*<button[^>]*>Limpar<\/button>/)
		expect(falha(true)).not.toContain('Etapa à vista')
		expect(falha(false)).not.toContain('Filtro ativo')
	})

	it('"Filtro ativo" só aparece com filtro, e "Limpar" chama aoLimparTudo', () => {
		expect(html).not.toContain('Filtro ativo')
		expect(desenhar({ filtroAtivo: true })).toContain('Filtro ativo')
		let limpou = 0
		const { arvore } = montarSemDom(Esteira, {
			...props,
			filtroAtivo: true,
			aoLimparTudo: () => limpou++,
		})
		const limpar = elementos(arvore).find(e => e.type === 'button' && e.props.children === 'Limpar')
		chamar(limpar?.props.onClick, { currentTarget: { closest: () => null } })
		expect(limpou).toBe(1)
	})

	it('o cartão não é link nem botão', () => {
		expect(cartoes(html)).toHaveLength(18)
		for (const cartao of cartoes(html)) expect(cartao).not.toMatch(/<a |<button|tabindex|role="button"/)
	})

	it('na Triagem e em Corretor, o cartão que pode ser enviado tem o botão com o nome da pessoa', () => {
		const enviados: string[] = []
		const triagem = props.colunas.TRIAGEM
		const [jose, ...outros] = triagem.cartoes.map(c => ({ ...c, podeEnviar: false }))
		const comUm = {
			...props.colunas,
			TRIAGEM: {
				...triagem,
				cartoes: [{ ...(jose as (typeof outros)[number]), podeEnviar: true }, ...outros],
			},
			CORRETOR: {
				...props.colunas.CORRETOR,
				cartoes: props.colunas.CORRETOR.cartoes.map((c, i) => ({ ...c, podeEnviar: i === 1 })),
			},
			VISITA: {
				...props.colunas.VISITA,
				cartoes: props.colunas.VISITA.cartoes.map(c => ({ ...c, podeEnviar: true })),
			},
		}
		const comBotao = cartoes(desenhar({ colunas: comUm, aoEnviar: () => {} })).filter(c =>
			c.includes('<button'),
		)
		expect(comBotao.map(c => texto(c.match(/<button[\s\S]*<\/button>/)?.[0] ?? '').trim())).toEqual([
			'Enviar ao corretor o lead José Carlos Melo',
			`Enviar ao corretor o lead ${props.colunas.CORRETOR.cartoes[1]?.nome}`,
		])
		// sem a quem enviar, a tela não passa o `aoEnviar`
		expect(cartoes(desenhar({ colunas: comUm })).join('')).not.toContain('<button')

		const { arvore } = montarSemDom(Cartao, {
			cartao: comUm.TRIAGEM.cartoes[0] as (typeof outros)[number],
			aoEnviar: id => enviados.push(id),
		})
		chamar(doTipo(arvore, Botao)[0]?.props.aoClicar)
		expect(enviados).toEqual(['José Carlos Melo'])
	})

	it('o vencido tem o texto do atraso, e não só a cor', () => {
		const vencidos = cartoes(html).filter(c => c.includes('data-tom="danger"'))
		expect(vencidos.map(c => texto(c).match(/(Espera|Sem contato|Sem retorno) há \d+ dias/)?.[0])).toEqual([
			'Espera há 2 dias',
			'Sem contato há 3 dias',
			'Sem retorno há 2 dias',
		])
	})

	it('as iniciais do corretor têm o nome inteiro', () => {
		expect(html).toMatch(/role="img" aria-label="Corretor: Marina Souza"[^>]*>[\s\S]*?MS/)
		expect(cartoes(colunas(html)[1] as string).join('')).not.toContain('Corretor:')
	})

	it('"mais 4" aparece com 7 pessoas e 3 cartões, e some com a coluna inteira', () => {
		expect(texto(colunas(html)[1] as string)).toContain('mais 4')
		const inteira = { ...props.colunas, TRIAGEM: { ...props.colunas.TRIAGEM, agora: 3 } }
		expect(texto(colunas(desenhar({ colunas: inteira }))[1] as string)).not.toMatch(/mais \d/)
	})

	it('clicar em "mais N" pede mais daquela coluna', () => {
		const pedidas: string[] = []
		const { arvore } = montarSemDom(Esteira, { ...props, aoAbrirMais: coluna => pedidas.push(coluna) })
		for (const coluna of doTipo(arvore, ColunaNaTela)) {
			const daColuna = montarSemDom(
				ColunaNaTela,
				coluna.props as unknown as Parameters<typeof ColunaNaTela>[0],
			)
			clicar(elementos(daColuna.arvore).find(e => e.type === 'button'))
		}
		expect(pedidas).toEqual(['DUDA', 'TRIAGEM', 'CORRETOR', 'VISITA', 'CREDITO', 'CONTRATO'])
	})

	it('só o "mais N" que abre o resto da coluna leva o foco a ela', () => {
		const focos = (agora: number) => {
			const pedidos: unknown[] = []
			const { arvore } = montarSemDom(ColunaNaTela, {
				coluna: 'TRIAGEM',
				dados: { ...props.colunas.TRIAGEM, agora },
			})
			const botao = elementos(arvore).find(e => e.type === 'button')
			const secao = { focus: (opcoes: unknown) => pedidos.push(opcoes) }
			chamar(botao?.props.onClick, { currentTarget: { closest: () => secao } })
			return pedidos
		}
		const abertos = props.colunas.TRIAGEM.cartoes.length
		expect(focos(abertos + 20)).toEqual([{ preventScroll: true }])
		expect(focos(abertos + 21)).toEqual([])
	})

	it('clicar em "Limpar filtros" chama aoLimparFiltros', () => {
		let limpou = 0
		const { arvore } = montarSemDom(Esteira, {
			...(SemResultado.args as Props),
			aoLimparFiltros: () => limpou++,
		})
		const botoes = doTipo(arvore, Botao)
		expect(botoes).toHaveLength(1)
		chamar(botoes[0]?.props.aoClicar)
		expect(limpou).toBe(1)
	})

	it('coluna vazia diz "Ninguém aqui agora"', () => {
		const vazia = renderToStaticMarkup(<Esteira {...(Vazia.args as Props)} />)
		expect(vazia.match(/Ninguém aqui agora/g)).toHaveLength(6)
		expect(vazia).not.toContain('Limpar filtros')
	})

	it('filtro sem ninguém oferece "Limpar filtros"', () => {
		const filtrada = renderToStaticMarkup(<Esteira {...(SemResultado.args as Props)} />)
		expect(filtrada).toContain('Limpar filtros')
		expect(filtrada).not.toContain('Ninguém aqui agora')
		expect(html).not.toContain('Limpar filtros')
	})

	it('a coluna Duda mostra as respostas, quando a pessoa escreveu e o caminho da aba (130.5)', () => {
		const duda = colunas(html)[0] as string
		expect(cartoes(duda).map(c => texto(c).trim())).toEqual([
			'Edson Ramos Pediu uma pessoa há 11 min',
			'Larissa Gomes Conversando respondendo agora',
			'Wellington Souza Falta o WhatsApp há 4 min',
		])
		expect(cartoes(duda).map(c => c.match(/data-dada/g)?.length)).toEqual([3, 2, 5])
		expect(duda).toContain('aria-label="5 de 6 respostas"')
		expect(cartoes(duda)[0]).toContain('data-tom="warn"')
		expect(duda).toContain('href="/dwhub/leads/duda"')
	})

	it('o resumo diz em quanto tempo a Duda responde, e um traço sem resposta no mês', () => {
		expect(texto(html)).toContain('Duda responde em 41 s')
		expect(texto(desenhar({ dudaRespondeEm: null }))).toContain('Duda responde em —')
	})

	it('sem meta, o resumo não mostra "meta de"', () => {
		expect(html).toContain('meta de 15')
		expect(desenhar({ meta: null })).not.toContain('meta de')
	})

	it('sem ninguém parado, o zero não fica vermelho', () => {
		expect(html).toMatch(/data-urgente="true">14</)
		expect(desenhar({ parados: 0 })).not.toContain('data-urgente')
	})

	it('as abas mostram as quatro telas, com a atual marcada', () => {
		const abas = renderToStaticMarkup(<AbasDeLeads ativa="lista" />)
		const links = [...abas.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)]
		expect(links.map(l => l[2])).toEqual(['Esteira', 'Lista', 'Tráfego', 'Duda'])
		expect(links[0]?.[1]).toContain('href="/dwhub/leads"')
		expect(links[0]?.[1]).not.toContain('aria-current')
		expect(links[1]?.[1]).toContain('href="/dwhub/leads/lista"')
		expect(links[1]?.[1]).toContain('aria-current="page"')
		expect(links[2]?.[1]).toContain('href="/dwhub/leads/trafego"')
	})
})

/** Task 130.6: as campanhas antes da Duda. */
describe('hub · a coluna Tráfego', () => {
	const comTrafego = ComTrafego.args as Props
	const comEle = renderToStaticMarkup(<Esteira {...comTrafego} />)

	it('sem ela, a tela é a de sempre', () => {
		expect(texto(html)).not.toMatch(/Tráfego \d|Investido/)
		expect(html).not.toContain('data-com-trafego')
	})

	it('vem primeiro, com as campanhas no ar, e a etapa escolhida continua a Triagem', () => {
		const [primeira, , triagem] = colunas(comEle)
		expect(colunas(comEle)).toHaveLength(7)
		expect(texto(primeira as string)).toContain('Tráfego 3 R$ 2.480 no mês')
		expect(texto(primeira as string)).toContain(
			'Use seu FGTS na entrada R$ 1.120, 66 leads R$ 16,97 por lead',
		)
		expect(primeira).not.toMatch(/data-escolhida|<a |<button/)
		expect(triagem).toMatch(/^<section[^>]*data-escolhida/)
	})

	it('o resumo ganha os dois números', () => {
		const resumo = texto(comEle.match(/<dl[\s\S]*?<\/dl>/)?.[0] ?? '')
		expect(resumo.trim()).toStartWith(
			'Investido em anúncios R$ 2.480 Custo por lead R$ 19,08 Duda responde em 41 s',
		)
	})

	it('no celular é a primeira etapa, e pode ser a escolhida', () => {
		const pedidas: string[] = []
		const { arvore } = montarSemDom(EtapasNaTela, {
			etapa: 'TRAFEGO',
			colunas: comTrafego.colunas,
			trafego: comTrafego.trafego,
			aoTrocar: etapa => pedidas.push(etapa),
		})
		clicar(elementos(arvore).find(e => e.type === 'button'))
		expect(pedidas).toEqual(['TRAFEGO'])
		const escolhida = renderToStaticMarkup(<Esteira {...comTrafego} etapa="TRAFEGO" />)
		expect(colunas(escolhida)[0]).toMatch(/^<section[^>]*data-escolhida/)
	})

	it('nenhuma campanha no ar diz isso', () => {
		const trafego = { ...(comTrafego.trafego as NonNullable<Props['trafego']>), campanhas: [] }
		expect(texto(renderToStaticMarkup(<Esteira {...comTrafego} trafego={trafego} />))).toContain(
			'Nenhuma campanha no ar',
		)
	})
})
