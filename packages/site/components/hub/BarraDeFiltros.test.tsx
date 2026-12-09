import { describe, expect, it, mock } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ListChecks, Megaphone, UserRound } from 'lucide-react'
import { PresenceContext } from 'motion/react'
import * as React from 'react'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mudancasDeLimparTudo } from '@/lib/hub/barraDeFiltros'
import { BarraDeFiltros, type BarraDeFiltrosProps, type DimensaoDoFiltro } from './BarraDeFiltros'
import { Botao } from './Botao'
import { CartaoDoDialogo } from './Dialogo'
import {
	FolhaDeFiltros,
	type FolhaDeFiltrosProps,
	oToqueFoiFora,
	posicaoDoPainel,
	prenderOFundo,
} from './FolhaDeFiltros'

/**
 * Sem DOM no teste (nem `happy-dom` nem testing-library no repo): o componente roda num dispatcher de hooks
 * mínimo, como no `CardImovel.test.tsx`. O `useState` sobrevive de uma "renderização" a outra, os efeitos não
 * rodam, e os cliques chamam o `onClick` de verdade do elemento, com um evento falso cujo `closest` devolve
 * uma barra falsa (os botões com `focus` espionado). O que só o navegador vê (o Esc, o Tab preso, a folha
 * virando painel ao redimensionar) é da prova de clique na story (A2c).
 */
const internos = (
	React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }
).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE

/** Um `useLayoutEffect` guardado pelo `montar`, para o teste rodar o efeito e a limpeza à mão. */
type EfeitoDeLayout = () => (() => void) | undefined

/**
 * `refs`: o `current` de cada `useRef`, pela ordem da chamada (o nó que o React ligaria). `layout`: onde guardar os
 * `useLayoutEffect` de cada renderização, que então o teste roda.
 */
function montar<P>(
	componente: (props: P) => ReactNode,
	props: P,
	opcoes: { refs?: unknown[]; layout?: EfeitoDeLayout[] } = {},
): () => ReactNode {
	const estados: unknown[] = []
	const refs: { current: unknown }[] = []
	return () => {
		let i = 0
		let r = 0
		const anterior = internos.H
		internos.H = {
			useState: (inicial: unknown) => {
				const k = i++
				if (!(k in estados)) estados[k] = inicial
				return [
					estados[k],
					(v: unknown) => {
						estados[k] = typeof v === 'function' ? v(estados[k]) : v
					},
				]
			},
			useRef: (inicial: unknown) => {
				const k = r++
				refs[k] ??= { current: opcoes.refs?.[k] ?? inicial }
				return refs[k]
			},
			useId: () => 'barra',
			useEffect: () => {},
			useLayoutEffect: (efeito: EfeitoDeLayout) => {
				opcoes.layout?.push(efeito)
			},
			useContext: (contexto: { _currentValue: unknown }) => contexto._currentValue,
		}
		try {
			return componente(props)
		} finally {
			internos.H = anterior
		}
	}
}

type Elemento = ReactElement<Record<string, unknown>>

function elementos(no: ReactNode): Elemento[] {
	if (Array.isArray(no)) return no.flatMap(elementos)
	if (!isValidElement(no)) return []
	const el = no as Elemento
	return [el, ...elementos(el.props.children as ReactNode)]
}

const porSlot = (arvore: ReactNode, slot: string) =>
	elementos(arvore).filter(e => e.props['data-slot'] === slot)

/** Chama o handler de uma prop; sem ele, o `TypeError` derruba o teste, como deve. */
const chamar = (handler: unknown, ...args: unknown[]) => (handler as (...a: unknown[]) => void)(...args)

const clicar = (el: Elemento | undefined, evento?: unknown) => chamar(el?.props.onClick, evento)

const focavel = () => ({ focus: mock((_?: FocusOptions) => {}) })

/** Uma barra falsa: o que o clique acha a partir do botão (`closest`), com o `focus` de cada alvo espionado. */
function barraFalsa(chips: number) {
	const tirar = Array.from({ length: chips }, focavel)
	const filtrar = focavel()
	const campo = focavel()
	const raiz = {
		querySelectorAll: (seletor: string) => (seletor === '[data-slot="tirar-filtro"]' ? tirar : []),
		querySelector: (seletor: string) =>
			seletor === '[data-slot="filtrar"]' ? filtrar : seletor === '[data-slot="busca"] input' ? campo : null,
	}
	return { tirar, filtrar, campo, evento: { currentTarget: { closest: () => raiz } } }
}

const TRIAGEM: DimensaoDoFiltro = {
	chave: 'triagem',
	nome: 'Triagem',
	icone: ListChecks,
	opcoes: [
		{ id: 'NAO_TRIADO', rotulo: 'Não triado' },
		{ id: 'PENDENTE', rotulo: 'Pendente' },
	],
	escolhido: null,
	todos: 'Todas as triagens',
}
const ORIGEM: DimensaoDoFiltro = {
	chave: 'origem',
	nome: 'Origem',
	icone: Megaphone,
	opcoes: [
		{ id: 'INSTAGRAM', rotulo: 'Instagram' },
		{ id: 'SITE', rotulo: 'Site' },
	],
	escolhido: 'INSTAGRAM',
	todos: 'Todas as origens',
}
const ATRIBUICAO: DimensaoDoFiltro = {
	chave: 'atribuicao',
	nome: 'Atribuição',
	icone: UserRound,
	opcoes: [
		{ id: 'SEM_CORRETOR', rotulo: 'Sem corretor' },
		{ id: 'COM_CORRETOR', rotulo: 'Com corretor' },
	],
	escolhido: 'SEM_CORRETOR',
	todos: 'Todas as atribuições',
}

const DIMENSOES = [TRIAGEM, ORIGEM, ATRIBUICAO]

function props(extra: Partial<BarraDeFiltrosProps> = {}): BarraDeFiltrosProps {
	return {
		dimensoes: DIMENSOES,
		aoTrocar: mock(() => {}),
		busca: { placeholder: 'Buscar por nome ou CPF', valor: '', aoMudar: mock(() => {}) },
		total: { total: 12, daAba: 34, unidade: ['lead', 'leads'] },
		...extra,
	}
}

/** A barra com a folha aberta pelo clique no "Filtrar", renderizada inteira. */
function barraAberta(p: BarraDeFiltrosProps): string {
	const render = montar(BarraDeFiltros, p)
	clicar(porSlot(render(), 'filtrar')[0])
	return renderToStaticMarkup(render())
}

describe('hub · BarraDeFiltros (125-A, C-2)', () => {
	it('não há Seletor de dimensão na barra', () => {
		const html = renderToStaticMarkup(<BarraDeFiltros {...props()} />)
		expect(html).not.toContain('data-slot="seletor"')
		expect(html).not.toContain('Todas as triagens')
		expect(html.match(/data-slot="filtrar"/g)).toHaveLength(1)
		expect(html).toMatch(/data-slot="filtrar"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"/)
	})

	it('o Filtrar diz quantos filtros estão ligados, com o rótulo das duas larguras no mesmo botão', () => {
		const ligado = renderToStaticMarkup(<BarraDeFiltros {...props()} />)
		expect(ligado).toMatch(/data-slot="filtrar" data-ativo=""/)
		expect(ligado).toContain('<span class="dwhub-filtrar-largo">Filtrar (2)</span>')
		expect(ligado).toContain('<span class="dwhub-filtrar-estreito">Filtros (2)</span>')

		const sem = renderToStaticMarkup(
			<BarraDeFiltros {...props({ dimensoes: [TRIAGEM, { ...ORIGEM, escolhido: null }] })} />,
		)
		expect(sem).not.toContain('data-ativo')
		expect(sem).toContain('<span class="dwhub-filtrar-largo">Filtrar</span>')
		expect(sem).toContain('<span class="dwhub-filtrar-estreito">Filtros</span>')
	})

	it('sem dimensão, sem o Filtrar e sem a folha (a B02)', () => {
		const html = renderToStaticMarkup(<BarraDeFiltros {...props({ dimensoes: [] })} />)
		expect(html).not.toContain('data-slot="filtrar"')
		expect(html).not.toContain('Filtrar')
	})

	it('as abas na 1ª linha; a busca, o Filtrar, o total, a ordem e o extra na linha de baixo, e depois os chips e o Limpar tudo, na ordem do Tab que é a da tela', () => {
		const html = renderToStaticMarkup(
			<BarraDeFiltros
				{...props({
					abas: <div data-slot="abas-da-tela" />,
					ordem: { ordem: 'RECENTES' },
					extra: <button type="button" data-slot="selecionar" />,
				})}
			/>,
		)
		const ordem = [
			'data-slot="abas-da-tela"',
			'class="dwhub-barra-de-filtros-linha"',
			'data-slot="busca"',
			'data-slot="filtrar"',
			'class="dwhub-barra-de-filtros-total"',
			'data-slot="ordem-da-lista"',
			'data-slot="selecionar"',
			'class="dwhub-barra-de-filtros-segunda"',
			'data-slot="tirar-filtro"',
			'data-slot="limpar-tudo"',
		].map(trecho => html.indexOf(trecho))
		expect(ordem.every(i => i >= 0)).toBe(true)
		expect(ordem).toEqual([...ordem].sort((a, b) => a - b))
		expect(html).toContain(
			'<p class="dwhub-barra-de-filtros-total"><strong class="dwhub-barra-de-filtros-numero">12</strong> de 34 leads</p>',
		)
	})

	it('a linha dos chips e do Limpar tudo só existe com chip ou busca', () => {
		const semNada = renderToStaticMarkup(
			<BarraDeFiltros
				{...props({
					dimensoes: [
						{ ...TRIAGEM, escolhido: null },
						{ ...ORIGEM, escolhido: null },
					],
					busca: { placeholder: 'Buscar', valor: '', aoMudar: () => {} },
				})}
			/>,
		)
		expect(semNada).not.toContain('dwhub-barra-de-filtros-segunda')

		// o par de controle: o mesmo cenário, só com busca, ganha a linha, com o Limpar tudo e sem chip
		const soBusca = renderToStaticMarkup(
			<BarraDeFiltros
				{...props({
					dimensoes: [
						{ ...TRIAGEM, escolhido: null },
						{ ...ORIGEM, escolhido: null },
					],
					busca: { placeholder: 'Buscar', valor: 'Ana', aoMudar: () => {} },
				})}
			/>,
		)
		expect(soBusca).toContain('dwhub-barra-de-filtros-segunda')
		expect(soBusca).toContain('data-slot="limpar-tudo"')
		expect(soBusca).not.toContain('data-slot="tirar-filtro"')
	})

	it('cada chip tem o ✕ com o nome "Tirar o filtro <nome>: <valor>"', () => {
		const html = renderToStaticMarkup(<BarraDeFiltros {...props()} />)
		expect(html.match(/data-slot="tirar-filtro"/g)).toHaveLength(2)
		expect(html).toContain('aria-label="Tirar o filtro Origem: Instagram"')
		expect(html).toContain('aria-label="Tirar o filtro Atribuição: Sem corretor"')
	})

	it('tirar um chip troca só aquela chave e leva o foco ao chip seguinte, sem rolar a página', () => {
		const p = props()
		const arvore = montar(BarraDeFiltros, p)()
		const { tirar, filtrar, evento } = barraFalsa(2)
		clicar(porSlot(arvore, 'tirar-filtro')[0], evento)
		expect(p.aoTrocar).toHaveBeenCalledWith({ origem: null })
		expect(tirar[1]?.focus).toHaveBeenCalledWith({ preventScroll: true })
		expect(filtrar.focus).not.toHaveBeenCalled()
	})

	it('tirar o último chip leva o foco ao Filtrar', () => {
		const p = props()
		const arvore = montar(BarraDeFiltros, p)()
		const { tirar, filtrar, evento } = barraFalsa(2)
		clicar(porSlot(arvore, 'tirar-filtro')[1], evento)
		expect(p.aoTrocar).toHaveBeenCalledWith({ atribuicao: null })
		expect(filtrar.focus).toHaveBeenCalledWith({ preventScroll: true })
		expect(tirar[0]?.focus).not.toHaveBeenCalled()
	})

	it('Limpar tudo zera o campo de busca', () => {
		const p = props({
			busca: { placeholder: 'Buscar por nome ou CPF', valor: 'ana', aoMudar: mock(() => {}) },
		})
		const arvore = montar(BarraDeFiltros, p)()
		const { campo, evento } = barraFalsa(2)
		clicar(porSlot(arvore, 'limpar-tudo')[0], evento)
		expect(p.busca?.aoMudar).toHaveBeenCalledWith('')
		expect(p.aoTrocar).toHaveBeenCalledTimes(1)
		expect(p.aoTrocar).toHaveBeenCalledWith(mudancasDeLimparTudo(DIMENSOES))
		expect(campo.focus).toHaveBeenCalledWith({ preventScroll: true })
	})

	it('o Limpar tudo só aparece com chip ou com busca que não é só espaço', () => {
		const semNada = props({ dimensoes: [TRIAGEM] })
		expect(renderToStaticMarkup(<BarraDeFiltros {...semNada} />)).not.toContain('Limpar tudo')
		const soEspaco = props({
			dimensoes: [TRIAGEM],
			busca: { placeholder: 'Buscar', valor: '   ', aoMudar: () => {} },
		})
		expect(renderToStaticMarkup(<BarraDeFiltros {...soEspaco} />)).not.toContain('Limpar tudo')
		const comBusca = props({
			dimensoes: [TRIAGEM],
			busca: { placeholder: 'Buscar', valor: 'ana', aoMudar: () => {} },
		})
		expect(renderToStaticMarkup(<BarraDeFiltros {...comBusca} />)).toContain('data-slot="limpar-tudo"')
	})
})

describe('hub · FolhaDeFiltros, o painel do desktop e a folha do celular (125-A, C-6, D-17)', () => {
	const folha = (extra: Partial<FolhaDeFiltrosProps> = {}): FolhaDeFiltrosProps => ({
		id: 'folha',
		dimensoes: DIMENSOES,
		aoTrocar: mock(() => {}),
		total: { total: 3, unidade: ['cliente', 'clientes'] },
		aoFechar: mock(() => {}),
		...extra,
	})

	it('o Filtrar abre um diálogo com as dimensões e as opções à vista, a escolhida marcada', () => {
		const html = barraAberta(props())
		expect(html).toMatch(/data-slot="filtrar"[^>]*aria-expanded="true" aria-controls="barra"/)
		expect(html).toMatch(/id="barra" class="dwhub-folha-de-filtros" role="dialog" aria-modal="true"/)
		for (const texto of [
			'Triagem',
			'Todas as triagens',
			'Não triado',
			'Pendente',
			'Origem',
			'Instagram',
			'Site',
		])
			expect(html).toContain(`${texto}</`)
		// a triagem sem filtro marca o "todos"; a origem, a Instagram
		expect(html).toContain('checked="" value=""/>Todas as triagens')
		expect(html).toContain('checked="" value="INSTAGRAM"/>Instagram')
		expect(html.match(/checked=""/g)).toHaveLength(3)
		// o foco entra no título (tabIndex -1), que nomeia o diálogo
		expect(html).toMatch(/<h2 id="[^"]+-titulo" tabindex="-1">Filtros<\/h2>/)
	})

	it('escolher aplica na hora: o "todos" manda null, a opção manda o id', () => {
		const p = folha()
		const radios = elementos(montar(FolhaDeFiltros, p)()).filter(e => e.type === 'input')
		const radio = (valor: string, nome: string) =>
			radios.find(r => r.props.value === valor && String(r.props.name).endsWith(nome))
		chamar(radio('PENDENTE', '-0')?.props.onChange)
		expect(p.aoTrocar).toHaveBeenLastCalledWith({ triagem: 'PENDENTE' })
		chamar(radio('', '-1')?.props.onChange)
		expect(p.aoTrocar).toHaveBeenLastCalledWith({ origem: null })
		expect(p.aoFechar).not.toHaveBeenCalled()
	})

	it('o rodapé diz "Ver N <unidade>" com o total e a unidade da tela', () => {
		const rodape = (total: FolhaDeFiltrosProps['total']) =>
			renderToStaticMarkup(<FolhaDeFiltros {...folha({ total })} />).match(
				/<footer class="dwhub-folha-de-filtros-rodape">(.*)<\/footer>/,
			)?.[1] ?? ''
		expect(rodape({ total: 3, unidade: ['cliente', 'clientes'] })).toContain('Ver 3 clientes</button>')
		expect(rodape({ total: 1, unidade: ['lead', 'leads'] })).toContain('Ver 1 lead</button>')
		expect(rodape({ total: 0, unidade: ['pessoa', 'pessoas'] })).toContain('Ver 0 pessoas</button>')
		expect(rodape({ total: 1234, unidade: ['processo', 'processos'] })).toContain(
			'Ver 1.234 processos</button>',
		)
		// relendo: sem número
		expect(rodape({ unidade: ['lead', 'leads'] })).toContain('Ver leads</button>')
		expect(rodape({ unidade: ['lead', 'leads'] })).not.toContain('Não foi possível contar')
		// a leitura falhou: o aviso, e o botão continua só fechando
		expect(rodape({ unidade: ['lead', 'leads'], erro: true })).toContain('Não foi possível contar')
	})

	it('o ✕ e o "Ver N" fecham; o Limpar tudo da folha limpa e leva o foco ao título', () => {
		const aoLimpar = mock(() => {})
		const p = folha({ aoLimpar })
		const arvore = montar(FolhaDeFiltros, p)()
		clicar(porSlot(arvore, 'fechar-filtros')[0])
		chamar(elementos(arvore).find(e => e.type === Botao)?.props.aoClicar)
		expect(p.aoFechar).toHaveBeenCalledTimes(2)

		const titulo = focavel()
		const dialogo = { querySelector: (s: string) => (s === 'h2' ? titulo : null) }
		clicar(porSlot(arvore, 'limpar-tudo-da-folha')[0], { currentTarget: { closest: () => dialogo } })
		expect(aoLimpar).toHaveBeenCalledTimes(1)
		expect(titulo.focus).toHaveBeenCalledWith({ preventScroll: true })
		expect(renderToStaticMarkup(<FolhaDeFiltros {...folha()} />)).not.toContain('Limpar tudo')
	})

	it('o toque fora do cartão fecha; dentro, não', () => {
		const dentro = {}
		const cartao = { contains: (no: unknown) => no === dentro }
		expect(oToqueFoiFora(cartao, {})).toBe(true)
		expect(oToqueFoiFora(cartao, dentro)).toBe(false)
		expect(oToqueFoiFora(null, {})).toBe(false)
	})

	it('o fundo não fica inert depois de fechar', () => {
		interface No {
			tagName: string
			parentElement: No | null
			children: No[]
			inert: boolean
		}
		const no = (tagName: string, children: No[] = []): No => {
			const criado: No = { tagName, parentElement: null, children, inert: false }
			for (const filho of children) filho.parentElement = criado
			return criado
		}
		const pagina = () => {
			const folhaAberta = no('DIV')
			const botao = no('BUTTON')
			const busca = no('LABEL')
			const filtrar = no('DIV', [botao, folhaAberta])
			const linha = no('DIV', [busca, filtrar])
			const lista = no('SECTION')
			const tela = no('DIV', [linha, lista])
			const navbar = no('NAV')
			const splash = no('DIV')
			splash.inert = true
			const body = no('BODY', [navbar, tela, splash])
			const head = no('HEAD')
			no('HTML', [head, body])
			return {
				folhaAberta,
				fundo: [botao, busca, lista, navbar],
				caminho: [filtrar, linha, tela, body, head],
				splash,
			}
		}

		const solta = pagina()
		const soltar = prenderOFundo(solta.folhaAberta)
		// aberto: tudo o que não leva à folha fica inerte; o caminho até ela, não
		expect(solta.fundo.map(n => n.inert)).toEqual([true, true, true, true])
		expect([solta.folhaAberta, ...solta.caminho].some(n => n.inert)).toBe(false)

		soltar()
		expect(solta.fundo.some(n => n.inert)).toBe(false)
		// o que já estava inerte antes (a tela debaixo da splash) continua
		expect(solta.splash.inert).toBe(true)

		// a ligação no componente: o efeito de layout prende a partir da raiz (o 1º `useRef`), e a limpeza dele, que o
		// React roda ao fechar (a folha sai da árvore), solta
		const ligada = pagina()
		const efeitos: EfeitoDeLayout[] = []
		montar(FolhaDeFiltros, folha(), { refs: [ligada.folhaAberta], layout: efeitos })()
		// o 1º efeito de layout é o do `inert`; o 2º, o da altura do painel (sem cartão aqui, não faz nada)
		expect(efeitos).toHaveLength(2)
		const limpeza = efeitos[0]?.()
		expect(ligada.fundo.map(n => n.inert)).toEqual([true, true, true, true])
		expect(typeof limpeza).toBe('function')
		limpeza?.()
		expect(ligada.fundo.some(n => n.inert)).toBe(false)
		expect(ligada.splash.inert).toBe(true)
	})

	/**
	 * Roda o efeito que mede o painel contra um cartão falso, cujo botão (o `offsetParent`) está em `botao`, numa
	 * janela de `alturaDaJanela`; devolve o que o efeito escreveu no cartão e como redimensionar a janela.
	 */
	function medirOPainel(botao: { top: number; bottom: number }, alturaDaJanela: number) {
		/** Os quadros de animação pedidos: o teste roda o próximo à mão, quando quer que passe um quadro. */
		const pedidos: (() => void)[] = []
		const janela = {
			innerHeight: alturaDaJanela,
			ouvinte: undefined as (() => void) | undefined,
			addEventListener: mock((_tipo: string, ouvinte: () => void) => {
				janela.ouvinte = ouvinte
			}),
			removeEventListener: mock((_tipo: string, _ouvinte: () => void) => {}),
			requestAnimationFrame: mock((chamar: () => void) => pedidos.push(chamar)),
			cancelAnimationFrame: mock((_quadro: number) => {}),
		}
		const setProperty = mock((_nome: string, _valor: string) => {})
		const setAttribute = mock((_nome: string, _valor: string) => {})
		const cartao = {
			offsetParent: { getBoundingClientRect: () => botao },
			style: { setProperty },
			setAttribute,
		}
		const global = globalThis as unknown as { window?: unknown }
		/** O `window` do teste só existe enquanto o efeito, o resize ou a limpeza rodam. */
		const comJanela = <T,>(roda: () => T): T => {
			global.window = janela
			try {
				return roda()
			} finally {
				delete global.window
			}
		}
		const efeitos: EfeitoDeLayout[] = []
		montar(FolhaDeFiltros, folha(), { refs: [null, cartao], layout: efeitos })()
		const soltar = comJanela(() => efeitos[1]?.())
		return {
			janela,
			setProperty,
			setAttribute,
			limpeza: () => comJanela(() => soltar?.()),
			/** Passa um quadro de animação: roda o que o efeito pediu para o próximo. */
			passarUmQuadro: () => comJanela(() => pedidos.pop()?.()),
			/** Quantos quadros estão à espera (o efeito pede o seguinte a cada um que roda). */
			quadrosPedidos: () => pedidos.length,
			/** Redimensiona a janela e roda o ouvinte do `resize`. */
			redimensionar: (altura: number) =>
				comJanela(() => {
					janela.innerHeight = altura
					janela.ouvinte?.()
				}),
		}
	}

	it('o painel termina dentro da janela, com o "Ver N" à vista', () => {
		// na A02 o Filtrar fica em y 396 a 444 (o painel começa 8 px abaixo): com a página travada, o painel só tem até o
		// pé da janela, menos a folga de 16
		expect(posicaoDoPainel({ top: 396, bottom: 444 }, 900)).toEqual({ lado: 'baixo', altura: 432, recuo: 0 })
		expect(posicaoDoPainel({ top: 396, bottom: 444 }, 768)).toEqual({ lado: 'baixo', altura: 300, recuo: 0 })

		// a ligação: ao abrir e a cada resize, o cartão ganha o lado, a altura e o recuo
		const { setProperty, setAttribute, redimensionar, janela, limpeza } = medirOPainel(
			{ top: 396, bottom: 444 },
			900,
		)
		expect(setProperty).toHaveBeenCalledWith('--folha-max', '432px')
		expect(setProperty).toHaveBeenLastCalledWith('--folha-recuo', '0px')
		expect(setAttribute).toHaveBeenLastCalledWith('data-lado', 'baixo')
		redimensionar(768)
		expect(setProperty).toHaveBeenCalledWith('--folha-max', '300px')
		expect(janela.addEventListener).toHaveBeenCalledWith('resize', janela.ouvinte)
		limpeza()
		expect(janela.removeEventListener).toHaveBeenCalledWith('resize', janela.ouvinte)
	})

	it('o painel abre para cima quando embaixo não cabe', () => {
		// 1280×720 com o Filtrar perto do pé (600 a 648): embaixo sobram 48, em cima 576
		expect(posicaoDoPainel({ top: 600, bottom: 648 }, 720)).toEqual({ lado: 'cima', altura: 576, recuo: 0 })
		// embaixo sobram exatamente 240 (o piso): cabe, e fica embaixo mesmo com mais lugar em cima
		expect(posicaoDoPainel({ top: 688, bottom: 736 }, 1000)).toEqual({ lado: 'baixo', altura: 240, recuo: 0 })
		// 915×412 deitado, Filtrar em 200 a 248: embaixo 140, em cima 176; nenhum lado dá os 240, a altura é o piso e o
		// painel recua 64 px sobre o botão em vez de sair da janela
		expect(posicaoDoPainel({ top: 200, bottom: 248 }, 412)).toEqual({ lado: 'cima', altura: 240, recuo: 64 })
		// os dois lados pequenos e embaixo é o maior: fica embaixo, com o piso (embaixo 190, em cima 126)
		expect(posicaoDoPainel({ top: 150, bottom: 198 }, 412)).toEqual({ lado: 'baixo', altura: 240, recuo: 50 })
		// a janela nem comporta o piso: a altura é a janela menos as duas folgas
		expect(posicaoDoPainel({ top: 60, bottom: 108 }, 200)).toEqual({ lado: 'baixo', altura: 168, recuo: 100 })

		// a ligação: o cartão recebe o lado, a altura e o recuo medidos, ao abrir e a cada resize
		const { setProperty, setAttribute, redimensionar } = medirOPainel({ top: 600, bottom: 648 }, 720)
		expect(setAttribute).toHaveBeenLastCalledWith('data-lado', 'cima')
		expect(setProperty).toHaveBeenCalledWith('--folha-max', '576px')
		redimensionar(1100)
		expect(setAttribute).toHaveBeenLastCalledWith('data-lado', 'baixo')
		expect(setProperty).toHaveBeenCalledWith('--folha-max', '428px')

		// o CSS acompanha, só no desktop: sobe a partir do topo do botão e recua pelo `--folha-recuo`
		const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8')
		const sobe = css.match(
			/@media \(min-width: 901px\) \{[^@]*\n\t\.dwhub-folha-de-filtros\[data-lado="cima"\] \{[^}]*top: auto;[^}]*bottom: calc\(100% \+ var\(--espaco-2\)\);[^}]*margin-bottom: calc\(-1 \* var\(--folha-recuo, 0px\)\);/,
		)
		expect(sobe).not.toBeNull()
	})

	/**
	 * Na A02, o cartão de envios para você aparece ou some acima da barra (releitura de 5 s, prazo de 5 min) com o painel
	 * aberto: o botão se move sem resize nem rolagem (a página está travada). Medido só ao abrir, o painel ficava onde
	 * estava, e o "Ver N" saía da janela.
	 */
	it('o painel aberto acompanha o botão que se move', () => {
		const botao = { top: 396, bottom: 444 }
		const { setProperty, setAttribute, passarUmQuadro, quadrosPedidos, limpeza, janela } = medirOPainel(
			botao,
			900,
		)
		expect(setAttribute).toHaveBeenLastCalledWith('data-lado', 'baixo')
		expect(setProperty).toHaveBeenCalledWith('--folha-max', '432px')

		// o botão desce para perto do pé da janela: o painel passa a abrir para cima, na altura que cabe
		botao.top = 600
		botao.bottom = 648
		passarUmQuadro()
		expect(setAttribute).toHaveBeenLastCalledWith('data-lado', 'cima')
		expect(setProperty).toHaveBeenLastCalledWith('--folha-recuo', '0px')
		expect(setProperty).toHaveBeenCalledWith('--folha-max', '576px')
		expect(quadrosPedidos(), 'cada quadro pede o seguinte').toBe(1)

		// o cartão some e o botão volta
		botao.top = 396
		botao.bottom = 444
		passarUmQuadro()
		expect(setAttribute).toHaveBeenLastCalledWith('data-lado', 'baixo')
		expect(setProperty).toHaveBeenLastCalledWith('--folha-recuo', '0px')

		// o botão parado: o quadro não escreve nada no cartão
		const escritas = setAttribute.mock.calls.length + setProperty.mock.calls.length
		passarUmQuadro()
		passarUmQuadro()
		expect(setAttribute.mock.calls.length + setProperty.mock.calls.length).toBe(escritas)

		// fechado (a limpeza do efeito): para de acompanhar
		limpeza()
		expect(janela.cancelAnimationFrame).toHaveBeenCalledTimes(1)
	})

	it('o cartão que sai fica inert', () => {
		const presenca = PresenceContext as unknown as { _currentValue: unknown }
		const anterior = presenca._currentValue
		const cartaoDe = () => {
			const filhos = elementos(montar(FolhaDeFiltros, folha())())
			return filhos.find(e => e.type === CartaoDoDialogo)
		}
		try {
			// presente: o cartão responde ao toque e ao Tab
			expect(cartaoDe()?.props.inert).toBeUndefined()
			// saindo (os 140 ms do `AnimatePresence`): o Esc + Tab não cai no ✕, e clicar numa opção não troca a URL
			presenca._currentValue = { isPresent: false, register: () => () => {} }
			expect(cartaoDe()?.props.inert).toBe(true)
		} finally {
			presenca._currentValue = anterior
		}
	})

	it('a folha e o painel são o mesmo componente, sem key por largura', () => {
		const render = montar(BarraDeFiltros, props())
		clicar(porSlot(render(), 'filtrar')[0])
		const arvore = render()
		// um só elemento da folha, com a key fixa do `AnimatePresence`: trocar o tipo ou a key por largura seria
		// desmontar e montar outra
		const folhas = elementos(arvore).filter(e => e.type === FolhaDeFiltros)
		expect(folhas).toHaveLength(1)
		expect(folhas[0]?.key).toBe('folha')
		const html = renderToStaticMarkup(arvore)
		expect(html.match(/role="dialog"/g)).toHaveLength(1)
		expect(html.match(/data-slot="filtrar"/g)).toHaveLength(1)
		// nenhum dos dois decide pela largura: a posição é do CSS (o que cruza 900 px de fato é da prova de clique A2c)
		for (const arquivo of ['BarraDeFiltros.tsx', 'FolhaDeFiltros.tsx'])
			expect(readFileSync(join(import.meta.dir, arquivo), 'utf8')).not.toMatch(/matchMedia|innerWidth/)
	})

	it('o CSS ancora o painel sob o botão no desktop e prende a folha à janela no celular', () => {
		const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8')
		// fora de media query (coluna 0): o painel ancorado sob o botão
		expect(css).toMatch(/\n\.dwhub-folha-de-filtros \{[^}]*position: absolute;/)
		// no bloco do celular: a folha de baixo, presa à janela
		expect(css).toMatch(
			/@media \(max-width: 900px\) \{[^@]*\n\t\.dwhub-folha-de-filtros \{[^}]*position: fixed;/,
		)
	})

	it('o CSS limita a altura pelo --folha-max', () => {
		const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8')
		expect(css).toMatch(
			/\n\.dwhub-folha-de-filtros \{[^}]*max-height: min\(560px, var\(--folha-max, 70vh\)\);/,
		)
	})

	// só o texto do CSS; a área de toque de verdade (44 px medidos, sem rolar a faixa) é da prova de clique na story
	it('a regra de ponteiro grosso inclui o ✕ do chip', () => {
		const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8')
		// o bloco `pointer: coarse` do item 66: o `::before` transparente de 44 × 44 centrado no controle
		const bloco = css.match(/@media \(pointer: coarse\) \{([^@]*?)\n\}/)?.[1] ?? ''
		const regras = [...bloco.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, lista = '', corpo = '']) => ({
			seletores: lista.split(',').map(s => s.trim()),
			corpo,
		}))
		const doSeletor = (seletor: string) => regras.find(r => r.seletores.includes(seletor))?.corpo ?? ''
		// o ✕ vira o ponto de referência do `::before`, e o `::before` mede 44 × 44
		expect(doSeletor('.dwhub-chip-de-filtro-tirar')).toContain('position: relative;')
		expect(doSeletor('.dwhub-chip-de-filtro-tirar::before')).toContain('width: max(100%, 44px);')
		expect(doSeletor('.dwhub-chip-de-filtro-tirar::before')).toContain('height: max(100%, 44px);')
	})

	it('a trava é pelo html:has, sem body.style', () => {
		const html = barraAberta(props())
		expect(html).toContain('class="dwhub-fundo-escurecido dwhub-folha-de-filtros-fundo"')
		const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8')
		expect(css).toMatch(/html:has\(\.dwhub-fundo-escurecido\) \{\s*overflow: hidden;/)
		for (const arquivo of ['BarraDeFiltros.tsx', 'FolhaDeFiltros.tsx'])
			expect(readFileSync(join(import.meta.dir, arquivo), 'utf8')).not.toContain('body.style')
	})
})
