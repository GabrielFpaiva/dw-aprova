import { describe, expect, it } from 'bun:test'
import { Bell } from '@phosphor-icons/react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Aviso } from '../lib/avisos'
import { iconeDoAviso } from '../lib/iconeDoAviso'
import { Explorar } from './Explorar'

const nada = () => {}
const html = () =>
	renderToStaticMarkup(
		<Explorar itens={[]} busca="" aoBuscar={nada} faixa={null} aoAbrir={nada} aoIrPara={nada} />,
	)

/** Task 109: o topo colorido com o avatar da cliente e a busca no cartão branco (`m4I76`). */
describe('13 · Explorar', () => {
	it('abre com o topo verde-claro, a saudação e o avatar da cliente', () => {
		const saida = html()
		expect(saida).toContain('bg-green-soft')
		expect(saida).toContain('Olá! Qual será o seu lar?')
		expect(saida).toContain('/mascote/cliente-explorar.png')
	})

	it('a busca é um cartão branco, não o campo `surface-warm` de antes', () => {
		const saida = html()
		expect(saida).toContain('shadow-busca')
		expect(saida).not.toContain('bg-surface-warm')
	})

	/** Revisão da #325: em 360 e 320 o texto de largura fixa (180) passava por baixo do avatar (200). Os dois acompanham a largura da tela. */
	it('o texto e o avatar são proporcionais à tela, para não se sobrepor em aparelho estreito', () => {
		const saida = html()
		expect(saida).toContain('w-5/12')
		expect(saida).toContain('w-1/2')
		expect(saida).not.toMatch(/[\s"]w-(45|50)[\s"]/)
	})
})

const comSaudacao = (props: Partial<Parameters<typeof Explorar>[0]> = {}) =>
	renderToStaticMarkup(
		<Explorar
			itens={[]}
			busca=""
			aoBuscar={() => {}}
			faixa={null}
			aoAbrir={() => {}}
			aoIrPara={() => {}}
			{...props}
		/>,
	)

/** O título da tela, inteiro: a saudação mora no `h1`. */
const titulo = (markup: string) => /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(markup)?.[1] ?? ''
const paraOLeitor = (h1: string) => /<span class="sr-only">([^<]*)<\/span>/.exec(h1)?.[1]
const naTela = (h1: string) =>
	/<span class="absolute inset-0">([\s\S]*?)<\/span><\/span>$/.exec(h1)?.[1] ?? ''

describe('13 · Explorar, a saudação (task 114)', () => {
	it('sem saudação dada, a do desenho: sem nome e com a frase do pen, parada', () => {
		const h1 = titulo(comSaudacao())
		expect(paraOLeitor(h1)).toBe('Olá! Qual será o seu lar?')
		expect(naTela(h1)).toBe('Olá! Qual será o seu lar?')
	})

	it('com o nome do cadastro, "Olá, Ana!" e a frase', () => {
		const h1 = titulo(comSaudacao({ saudacao: { nome: 'Ana', frase: 'Tudo bem com você?', digitar: false } }))
		expect(paraOLeitor(h1)).toBe('Olá, Ana! Tudo bem com você?')
	})

	it('digitando, o leitor de tela já tem a frase inteira, e a tela começa só com o "Olá" e o cursor', () => {
		const h1 = titulo(comSaudacao({ saudacao: { nome: null, frase: 'Tudo bem com você?', digitar: true } }))
		expect(paraOLeitor(h1)).toBe('Olá! Tudo bem com você?')
		expect(naTela(h1)).toContain('Olá! ')
		expect(naTela(h1)).not.toContain('Tudo')
		expect(naTela(h1)).toContain('cursor-da-saudacao')
	})

	it('a frase inteira fica guardando o lugar por baixo, e a altura não pula enquanto digita', () => {
		const h1 = titulo(comSaudacao({ saudacao: { nome: null, frase: 'Tudo bem com você?', digitar: true } }))
		expect(h1).toContain('<span class="invisible">Olá! Tudo bem com você?</span>')
	})

	it('com o nome ainda a caminho, não digita nada: só guarda o lugar', () => {
		const h1 = titulo(
			comSaudacao({ saudacao: { nome: null, frase: 'Tudo bem com você?', digitar: true, aguardando: true } }),
		)
		expect(h1).not.toContain('cursor-da-saudacao')
		expect(h1).toContain('<span class="invisible">Olá! Tudo bem com você?</span>')
	})
})

const AGORA = new Date(2026, 9, 22, 12, 0).getTime()
const aviso = (
	titulo: string,
	corpo: string,
	chegouEm: number | null,
	lido = false,
	tipo: string | null = null,
): Aviso => ({
	id: titulo,
	titulo,
	corpo,
	tipo,
	chegouEm,
	achadoEm: chegouEm ?? 0,
	lido,
})
const AVISOS: Aviso[] = [
	aviso('Sua visita é amanhã', 'Amanhã, 23/10 às 10h. Até lá!', AGORA - 2 * 3_600_000, false, 'LEMBRETE_24H'),
	aviso(
		'Visita marcada',
		'Sua visita ficou para 23/10 às 10h.',
		new Date(2026, 9, 21, 9, 0).getTime(),
		true,
		'CONFIRMACAO',
	),
]
/** O `svg` de cada item do painel, na ordem. */
const iconesDoPainel = (markup: string) =>
	[...markup.matchAll(/<li><button[^>]*><span aria-hidden="true"[^>]*>(<svg[\s\S]*?<\/svg>)<\/span>/g)].map(
		m => m[1],
	)
const comSino = (sino: Partial<NonNullable<Parameters<typeof Explorar>[0]['sino']>>) =>
	comSaudacao({
		sino: {
			avisos: [],
			aberto: false,
			agora: AGORA,
			aoAlternar: () => {},
			aoFechar: () => {},
			aoVerAviso: () => {},
			...sino,
		},
	})
/** O botão do sino, inteiro. */
const sino = (markup: string) =>
	/<button[^>]*aria-controls="painel-de-notificacoes"[^>]*>[\s\S]*?<\/button>/.exec(markup)?.[0] ?? ''

/** Task 112: o sino no topo (`m4I76` sem notificação, `A1COVF` com, `K24kbd` aberto e `imFw7` aberto sem nenhuma). */
describe('13 · Explorar, o sino de notificações (task 112)', () => {
	it('sem aviso: o sino fechado, "Notificações", sem número', () => {
		for (const markup of [comSaudacao(), comSino({})]) {
			const botao = sino(markup)
			expect(botao).toContain('aria-label="Notificações"')
			expect(botao).toContain('aria-expanded="false"')
			expect(botao).not.toContain('bg-navy')
			expect(markup).not.toContain('id="painel-de-notificacoes"')
		}
	})

	it('é um botão de 44 de toque, acima do mínimo de 24', () => {
		expect(sino(comSino({}))).toMatch(/class="[^"]*\bsize-11\b/)
	})

	it('com avisos novos: o número no sino e o nome com quantas são', () => {
		const botao = sino(comSino({ avisos: [AVISOS[0] as Aviso, { ...(AVISOS[1] as Aviso), lido: false }] }))
		expect(botao).toContain('aria-label="2 notificações novas"')
		expect(botao).toMatch(/<span aria-hidden="true" class="[^"]*bg-navy[^"]*">2<\/span>/)
	})

	it('os lidos não contam, e mais de 9 vira "9+"', () => {
		expect(sino(comSino({ avisos: AVISOS }))).toContain('aria-label="1 notificação nova"')
		const muitos = Array.from({ length: 12 }, (_, i) => aviso(`Aviso ${i}`, 'x', AGORA))
		expect(sino(comSino({ avisos: muitos }))).toMatch(/>9\+<\/span>/)
	})

	/** revisar-pr §6: `aria-live`, e não `role="status"`, para não disputar o `status` com o aviso da tela. */
	it('a chegada de aviso é anunciada ao leitor de tela, fora do botão', () => {
		const markup = comSino({ avisos: AVISOS })
		expect(markup).toMatch(/<span aria-live="polite" class="sr-only">1 notificação nova<\/span>/)
		expect(markup).not.toContain('role="status"')
	})

	it('aberto: o painel com os avisos, a hora de cada um e a marca do novo; o sino sem número', () => {
		const markup = comSino({ avisos: AVISOS, aberto: true })
		const botao = sino(markup)
		expect(botao).toContain('aria-expanded="true"')
		expect(botao).toContain('aria-label="Notificações"')
		expect(botao).not.toContain('bg-navy')
		expect(botao).toContain('bg-green-dark')
		const painel = /<section id="painel-de-notificacoes"[\s\S]*?<\/section>/.exec(markup)?.[0] ?? ''
		expect(painel).toContain('Sua visita é amanhã')
		expect(painel).toContain('Amanhã, 23/10 às 10h. Até lá!')
		expect(painel).toContain('há 2 horas')
		expect(painel).toContain('ontem')
		expect(painel.match(/<span class="sr-only">Nova: <\/span>/g)).toHaveLength(1)
		expect(painel).toContain('Aqui aparecem os avisos das suas visitas.')
	})

	/** Pedido do Cauet: o ícone de cada aviso diz o tipo, pelo mapa de `lib/iconeDoAviso.ts`, e é só enfeite. */
	it('aberto: cada aviso com o ícone do seu tipo, escondido do leitor de tela; sem tipo, o sino', () => {
		const tipos = [
			'LEMBRETE_2H',
			'LEMBRETE_24H',
			'AVISO_ALTERACAO',
			'CONFIRMACAO',
			'AVISO_CANCELAMENTO',
			'OUTRO',
			null,
		]
		const avisos = tipos.map((tipo, i) => aviso(`Aviso ${i}`, 'x', AGORA, false, tipo))
		const icones = iconesDoPainel(comSino({ avisos, aberto: true }))
		expect(icones).toHaveLength(tipos.length)
		tipos.forEach((tipo, i) => {
			const Icone = iconeDoAviso(tipo)
			expect(icones[i]).toBe(renderToStaticMarkup(<Icone size={20} />))
		})
		expect(icones[5]).toBe(renderToStaticMarkup(<Bell size={20} />))
		expect(new Set(icones.slice(0, 5)).size).toBe(5)
	})

	/** Com os 20 avisos que a caixa guarda, o painel não passa da barra de baixo: a lista rola dentro dele. */
	it('a lista do painel rola dentro dele, e o painel cabe no espaço até a barra de baixo', () => {
		const markup = comSino({ avisos: AVISOS, aberto: true })
		expect(markup).toMatch(/<section id="painel-de-notificacoes"[^>]*class="[^"]*\bmin-h-0\b/)
		expect(markup).toMatch(/<ul class="[^"]*\bmin-h-0\b[^"]*\boverflow-y-auto\b/)
	})

	it('aberto sem nenhum aviso: diz que não há', () => {
		const markup = comSino({ aberto: true })
		expect(markup).toContain('Nenhuma notificação por enquanto.')
		expect(markup).toContain('Aqui aparecem os avisos das suas visitas.')
	})

	it('o aviso sem hora (o da bandeja do Android) aparece sem ela', () => {
		const markup = comSino({
			avisos: [aviso('Visita marcada', 'Sua visita ficou para 23/10.', null)],
			aberto: true,
		})
		expect(markup).toContain('Visita marcada')
		expect(markup).not.toContain('há ')
	})
})
