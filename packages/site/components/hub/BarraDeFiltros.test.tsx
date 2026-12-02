import { describe, expect, it, mock } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ListChecks, Megaphone, UserRound } from 'lucide-react'
import * as React from 'react'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mudancasDeLimparTudo } from '@/lib/hub/barraDeFiltros'
import { BarraDeFiltros, type BarraDeFiltrosProps, type DimensaoDoFiltro } from './BarraDeFiltros'
import { Botao } from './Botao'
import {
	alturaDoPainel,
	FolhaDeFiltros,
	type FolhaDeFiltrosProps,
	oToqueFoiFora,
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

	it('as abas na 1ª linha; a busca, o Filtrar, os chips, o total, a ordem e o extra na linha de baixo, nessa ordem', () => {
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
			'data-slot="tirar-filtro"',
			'data-slot="limpar-tudo"',
			'class="dwhub-barra-de-filtros-total"',
			'data-slot="ordem-da-lista"',
			'data-slot="selecionar"',
		].map(trecho => html.indexOf(trecho))
		expect(ordem.every(i => i >= 0)).toBe(true)
		expect(ordem).toEqual([...ordem].sort((a, b) => a - b))
		expect(html).toContain(
			'<p class="dwhub-barra-de-filtros-total"><strong class="dwhub-barra-de-filtros-numero">12</strong> de 34 leads</p>',
		)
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

	it('o painel termina dentro da janela, com o "Ver N" à vista', () => {
		// na A02 o Filtrar fica em y ≈ 396 e o painel começa em 452: com a página travada, ele só tem até o pé da janela
		expect(alturaDoPainel(452, 900)).toBe(432)
		expect(alturaDoPainel(452, 768)).toBe(300)
		const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8')
		expect(css).toMatch(
			/\n\.dwhub-folha-de-filtros \{[^}]*max-height: min\(560px, var\(--folha-max, 70vh\)\);/,
		)

		// a ligação: ao abrir e a cada resize, o cartão ganha a altura que sobra abaixo dele
		let aoRedimensionar: (() => void) | undefined
		const janela = {
			innerHeight: 900,
			addEventListener: mock((_tipo: string, ouvinte: () => void) => {
				aoRedimensionar = ouvinte
			}),
			removeEventListener: mock((_tipo: string, _ouvinte: () => void) => {}),
		}
		const global = globalThis as unknown as { window?: unknown }
		global.window = janela
		try {
			const setProperty = mock((_nome: string, _valor: string) => {})
			// o cartão a 56 px do topo da caixa do botão (48 + a folga de 8), que está em y = 396
			const cartao = {
				offsetTop: 56,
				offsetParent: { getBoundingClientRect: () => ({ top: 396 }) },
				style: { setProperty },
			}
			const efeitos: EfeitoDeLayout[] = []
			montar(FolhaDeFiltros, folha(), { refs: [null, cartao], layout: efeitos })()
			const limpeza = efeitos[1]?.()
			expect(setProperty).toHaveBeenLastCalledWith('--folha-max', '432px')
			janela.innerHeight = 768
			aoRedimensionar?.()
			expect(setProperty).toHaveBeenLastCalledWith('--folha-max', '300px')
			expect(janela.addEventListener).toHaveBeenCalledWith('resize', aoRedimensionar)
			limpeza?.()
			expect(janela.removeEventListener).toHaveBeenCalledWith('resize', aoRedimensionar)
		} finally {
			delete global.window
		}
	})

	it('cruzar 900 px com a folha aberta não a desmonta', () => {
		const global = globalThis as unknown as { matchMedia?: unknown; innerWidth?: number }
		const naLargura = (largura: number) => {
			global.innerWidth = largura
			global.matchMedia = (consulta: string) => {
				const min = Number(consulta.match(/min-width:\s*(\d+)/)?.[1] ?? 0)
				const max = Number(consulta.match(/max-width:\s*(\d+)/)?.[1] ?? Number.POSITIVE_INFINITY)
				return {
					matches: largura >= min && largura <= max,
					media: consulta,
					addEventListener() {},
					removeEventListener() {},
				}
			}
			const render = montar(BarraDeFiltros, props())
			clicar(porSlot(render(), 'filtrar')[0])
			const arvore = render()
			// o elemento da folha, pelo tipo e pela chave: trocar um ou outro na largura é desmontar e montar outra
			const folhas = elementos(arvore)
				.filter(e => e.type === FolhaDeFiltros)
				.map(e => e.key)
			return { html: renderToStaticMarkup(arvore), folhas }
		}
		try {
			const noCelular = naLargura(390)
			const noDesktop = naLargura(1024)
			// o mesmo diálogo, o mesmo botão, nas duas larguras: nada troca por JS, a posição é do CSS
			expect(noDesktop.folhas).toEqual(noCelular.folhas)
			expect(noCelular.folhas).toHaveLength(1)
			expect(noDesktop.html).toBe(noCelular.html)
			expect(noCelular.html.match(/role="dialog"/g)).toHaveLength(1)
			expect(noCelular.html.match(/data-slot="filtrar"/g)).toHaveLength(1)
		} finally {
			delete global.matchMedia
			delete global.innerWidth
		}

		const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8')
		// fora de media query (coluna 0): o painel ancorado sob o botão
		expect(css).toMatch(/\n\.dwhub-folha-de-filtros \{[^}]*position: absolute;/)
		// no bloco do celular: a folha de baixo, presa à janela
		expect(css).toMatch(
			/@media \(max-width: 900px\) \{[^@]*\n\t\.dwhub-folha-de-filtros \{[^}]*position: fixed;/,
		)
	})

	it('a trava de rolagem é a do html:has(fundo), nunca body.style', () => {
		const html = barraAberta(props())
		expect(html).toContain('class="dwhub-fundo-escurecido dwhub-folha-de-filtros-fundo"')
		const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8')
		expect(css).toMatch(/html:has\(\.dwhub-fundo-escurecido\) \{\s*overflow: hidden;/)
		for (const arquivo of ['BarraDeFiltros.tsx', 'FolhaDeFiltros.tsx'])
			expect(readFileSync(join(import.meta.dir, arquivo), 'utf8')).not.toContain('body.style')
	})
})
