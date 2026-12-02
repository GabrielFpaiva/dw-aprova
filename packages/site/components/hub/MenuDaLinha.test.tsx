import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import {
	acompanharOGatilho,
	escolherNoMenu,
	fecharPelaJanela,
	focoAoSairDaLeitura,
	gatilhoMudou,
	type ItemDoMenu,
	ItensDoMenu,
	MenuDaLinha,
	ouvirOQueFechaOMenu,
	posicaoDoMenu,
} from './MenuDaLinha'

const nada = () => {}
const itens: ItemDoMenu[] = [
	{ id: 'delegar', rotulo: 'Delegar', aoEscolher: nada },
	{ id: 'encerrar', rotulo: 'Encerrar', perigo: true, aoEscolher: nada },
]

/** 125-B, C-14: o ⋯ da linha (`MenuDaLinha`). Sem DOM no teste: a marcação e as regras, cada uma por função. */
describe('hub · MenuDaLinha · o ⋯ e o menu', () => {
	it('o ⋯ é um botão de menu com o nome da linha, fechado e sem itens', () => {
		const html = renderToStaticMarkup(<MenuDaLinha nome="Ana Lima" itens={itens} />)
		expect(html).toMatch(/<button[^>]*type="button"/)
		expect(html).toContain('aria-haspopup="menu"')
		expect(html).toContain('aria-expanded="false"')
		expect(html).toContain('aria-label="Mais ações para Ana Lima"')
		expect(html).toContain('data-slot="menu-da-linha"')
		expect(html).not.toContain('role="menu"')
		expect(html).not.toContain('Encerrar')
	})

	it('o menu aberto: role menu nomeado pelo ⋯, um menuitem por item com data-slot, e o de perigo marcado', () => {
		const html = renderToStaticMarkup(
			<ItensDoMenu id="m" rotuladoPor="g" itens={itens} referencias={{ current: [] }} aoEscolher={nada} />,
		)
		expect(html).toMatch(/<div[^>]*id="m"[^>]*role="menu"[^>]*aria-labelledby="g"/)
		expect(html.match(/role="menuitem"/g)).toHaveLength(2)
		expect(html).toMatch(/<button[^>]*role="menuitem"[^>]*data-slot="menu-da-linha-item"[^>]*>Delegar</)
		expect(html).toMatch(/<button[^>]*data-perigo=""[^>]*>Encerrar</)
		expect(html).not.toMatch(/data-perigo=""[^>]*>Delegar</)
	})
})

describe('hub · MenuDaLinha · escolher um item', () => {
	/**
	 * A ação abre um diálogo (Encerrar, Delegar), e o diálogo guarda quem tinha o foco para devolvê-lo ao
	 * fechar (`Dialogo.tsx`, `useFocoDoDialogo`). Com o foco ainda no item, que some com o menu, o diálogo
	 * fechava e o foco caía no `body` (#280).
	 */
	it('o item devolve o foco ao ⋯ antes de chamar a ação', () => {
		let foco = 'item'
		let opcoes: FocusOptions | undefined
		const ordem: string[] = []
		escolherNoMenu(
			{ id: 'encerrar', rotulo: 'Encerrar', aoEscolher: () => ordem.push(`ação com o foco no ${foco}`) },
			{
				fechar: () => ordem.push('fechou'),
				gatilho: {
					focus: o => {
						foco = '⋯'
						opcoes = o
					},
				},
			},
		)
		expect(ordem).toEqual(['fechou', 'ação com o foco no ⋯'])
		expect(opcoes).toEqual({ preventScroll: true })
	})
})

/** Um alvo de eventos que anota o que foi ouvido, com as opções, e o que foi largado. */
function janelaDeMentira() {
	const ouvintes = new Map<string, { ouvinte: () => void; opcoes: unknown }>()
	return {
		ouvintes,
		addEventListener: (tipo: string, ouvinte: () => void, opcoes?: unknown) => {
			ouvintes.set(tipo, { ouvinte, opcoes })
		},
		removeEventListener: (tipo: string, ouvinte: () => void) => {
			if (ouvintes.get(tipo)?.ouvinte === ouvinte) ouvintes.delete(tipo)
		},
	}
}

/**
 * O menu é `position: fixed` (o painel da A02 rola de lado entre 901 e 1439 px e cortaria um menu
 * absoluto): a posição é a do ⋯ na abertura. Se a página ou o painel rolam, ou a janela muda de
 * tamanho, o menu ficaria solto longe da linha. Ele fecha.
 */
describe('hub · MenuDaLinha · o que fecha o menu', () => {
	it('o menu fecha ao rolar', () => {
		const janela = janelaDeMentira()
		let fechou = 0
		const parar = ouvirOQueFechaOMenu(janela, () => fechou++)
		janela.ouvintes.get('scroll')?.ouvinte()
		expect(fechou).toBe(1)
		// na captura: a rolagem de um painel não sobe até a janela
		expect(janela.ouvintes.get('scroll')?.opcoes).toEqual({ capture: true, passive: true })
		parar()
		expect(janela.ouvintes.has('scroll')).toBe(false)
	})

	it('o menu fecha ao redimensionar', () => {
		const janela = janelaDeMentira()
		let fechou = 0
		const parar = ouvirOQueFechaOMenu(janela, () => fechou++)
		janela.ouvintes.get('resize')?.ouvinte()
		expect(fechou).toBe(1)
		parar()
		expect(janela.ouvintes.has('resize')).toBe(false)
	})

	/**
	 * Rolar e redimensionar fecham o menu, mas o ⋯ continua na linha: o foco volta a ele (decisão do
	 * consultor, opção B). A região da lista (`focoDeRetorno`) é só para quando o ⋯ desmonta.
	 */
	function fecharPor(gatilho: 'scroll' | 'resize') {
		const janela = janelaDeMentira()
		const passos: unknown[] = []
		const parar = ouvirOQueFechaOMenu(janela, () =>
			fecharPelaJanela({
				fechar: () => passos.push('fechou'),
				gatilho: { focus: opcoes => passos.push({ '⋯': opcoes }) },
				focoDeRetorno: () => {
					passos.push('focoDeRetorno')
					return { focus: opcoes => passos.push({ região: opcoes }) }
				},
			}),
		)
		janela.ouvintes.get(gatilho)?.ouvinte()
		parar()
		return passos
	}

	it('ao rolar o foco volta ao ⋯', () => {
		expect(fecharPor('scroll')).toEqual(['fechou', { '⋯': { preventScroll: true } }])
	})

	it('ao redimensionar o foco volta ao ⋯', () => {
		expect(fecharPor('resize')).toEqual(['fechou', { '⋯': { preventScroll: true } }])
	})

	/**
	 * A releitura de 30 s da A02 tira a linha (o lead foi enviado, triado ou encerrado por outra pessoa):
	 * o ⋯ e o menu desmontam com ela, e o foco, que estava num item, cairia no `body`. Ele vai à região
	 * da lista (`focoDeRetorno`), sem rolar. Com o menu fechado e o foco fora do ⋯, a linha que sai não
	 * mexe no foco.
	 */
	it('o menu fecha quando a linha sai da leitura', () => {
		const focados: unknown[] = []
		const regiao = { focus: (opcoes?: FocusOptions) => focados.push(opcoes) }
		focoAoSairDaLeitura({ aberto: true, gatilhoComFoco: false }, () => regiao)
		expect(focados).toEqual([{ preventScroll: true }])
		// fechado e com o foco fora do ⋯ (num diálogo, noutro campo): a linha que sai não mexe no foco
		focoAoSairDaLeitura({ aberto: false, gatilhoComFoco: false }, () => regiao)
		expect(focados).toHaveLength(1)
	})

	/**
	 * Rolar fecha o menu e o foco volta ao ⋯ (`fecharPelaJanela`); se a releitura tira a linha depois, o
	 * menu já está fechado e o foco está no ⋯, que desmonta: sem a região, o foco cairia no `body`.
	 */
	it('a linha sai com o foco no ⋯ e o foco vai à região', () => {
		const focados: unknown[] = []
		const regiao = { focus: (opcoes?: FocusOptions) => focados.push(opcoes) }
		focoAoSairDaLeitura({ aberto: false, gatilhoComFoco: true }, () => regiao)
		expect(focados).toEqual([{ preventScroll: true }])
	})
})

describe('hub · MenuDaLinha · onde o menu abre', () => {
	const janela = { largura: 1280, altura: 800 }

	it('abre embaixo do ⋯, alinhado à direita dele', () => {
		expect(posicaoDoMenu({ top: 200, bottom: 228, right: 1200 }, 120, janela)).toEqual({
			top: 228,
			right: 80,
		})
	})

	it('abre para cima quando falta espaço embaixo e sobra em cima', () => {
		expect(posicaoDoMenu({ top: 700, bottom: 728, right: 1200 }, 120, janela)).toEqual({
			bottom: 100,
			right: 80,
		})
	})
})

/**
 * A releitura de 30 s da A02 põe ou tira uma linha acima da que tem o menu aberto: o ⋯ anda e nenhum
 * `scroll` nem `resize` dispara, então o menu (`position: fixed`) ficaria encostado na linha vizinha. Um laço
 * de `requestAnimationFrame` compara o retângulo do ⋯ e recalcula a posição quando ele muda.
 */
describe('hub · MenuDaLinha · o menu acompanha o ⋯', () => {
	const retangulo = { top: 200, bottom: 228, right: 1200 }

	/** O `requestAnimationFrame` de mentira: `quadro()` roda o que está agendado, um quadro por vez. */
	function relogioDeMentira() {
		const agendados = new Map<number, () => void>()
		let proximo = 1
		return {
			agendados,
			agendar: (passo: () => void) => {
				agendados.set(proximo, passo)
				return proximo++
			},
			cancelar: (id: number) => {
				agendados.delete(id)
			},
			quadro: () => {
				const passos = [...agendados.values()]
				agendados.clear()
				for (const passo of passos) passo()
			},
		}
	}

	it('só recalcula quando o retângulo do ⋯ mudou', () => {
		expect(gatilhoMudou(retangulo, { ...retangulo })).toBe(false)
		expect(gatilhoMudou(retangulo, { ...retangulo, top: 228, bottom: 256 })).toBe(true)
		expect(gatilhoMudou(retangulo, { ...retangulo, right: 1180 })).toBe(true)
	})

	it('o menu acompanha o ⋯ quando a linha muda de lugar', () => {
		const relogio = relogioDeMentira()
		let doGatilho = retangulo
		const recalculados: unknown[] = []
		acompanharOGatilho(
			{
				ler: () => doGatilho,
				recalcular: novo => recalculados.push(novo),
				agendar: relogio.agendar,
				cancelar: relogio.cancelar,
			},
			retangulo,
		)
		// o ⋯ parado: nenhum recálculo, e o laço segue agendado
		relogio.quadro()
		expect(recalculados).toEqual([])
		// a releitura pôs uma linha acima: o ⋯ desceu 56 px
		doGatilho = { top: 256, bottom: 284, right: 1200 }
		relogio.quadro()
		expect(recalculados).toEqual([{ top: 256, bottom: 284, right: 1200 }])
		// o mesmo lugar no quadro seguinte: não recalcula de novo
		relogio.quadro()
		expect(recalculados).toHaveLength(1)
		// e uma nova mudança volta a recalcular, comparando com o último retângulo
		doGatilho = { top: 200, bottom: 228, right: 1200 }
		relogio.quadro()
		expect(recalculados).toHaveLength(2)
	})

	it('o laço para quando o menu fecha: nada mais é lido nem agendado', () => {
		const relogio = relogioDeMentira()
		let leituras = 0
		const recalculados: unknown[] = []
		const parar = acompanharOGatilho(
			{
				ler: () => {
					leituras++
					return { top: 256, bottom: 284, right: 1200 }
				},
				recalcular: novo => recalculados.push(novo),
				agendar: relogio.agendar,
				cancelar: relogio.cancelar,
			},
			retangulo,
		)
		parar()
		expect(relogio.agendados.size).toBe(0)
		relogio.quadro()
		expect(leituras).toBe(0)
		expect(recalculados).toEqual([])
	})

	it('o ⋯ que sumiu da página não recalcula e o laço segue', () => {
		const relogio = relogioDeMentira()
		const recalculados: unknown[] = []
		acompanharOGatilho(
			{
				ler: () => undefined,
				recalcular: novo => recalculados.push(novo),
				agendar: relogio.agendar,
				cancelar: relogio.cancelar,
			},
			retangulo,
		)
		relogio.quadro()
		expect(recalculados).toEqual([])
		expect(relogio.agendados.size).toBe(1)
	})
})

/**
 * O ⋯ aberto (`aria-expanded="true"`) tem de se distinguir da linha: a linha clicável em hover ou
 * `:focus-within` já usa `--bg`, e o ⋯ com o mesmo fundo some nela. Aberto leva o par do `Seletor` ligado
 * (`--navy-soft` com `--navy`); o hover fica em outro token, também diferente de `--bg`.
 */
describe('hub · MenuDaLinha · o ⋯ aberto no CSS', () => {
	const css = readFileSync(join(import.meta.dir, 'catalogo.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

	/** Cada regra (`seletores { corpo }`) que fala do gatilho `.dwhub-menu-da-linha-gatilho`, na ordem do arquivo. */
	const regras = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.map(([, seletores, corpo]) => ({
			seletores: (seletores ?? '').split(',').map(s => s.trim()),
			corpo: corpo ?? '',
		}))
		.filter(({ seletores }) => seletores.some(s => /\.dwhub-menu-da-linha-gatilho(?![\w-])/.test(s)))

	it('o ⋯ aberto não usa a cor da linha', () => {
		const abertas = regras.filter(({ seletores }) =>
			seletores.some(s => s.includes('[aria-expanded="true"]')),
		)
		const comHover = regras.filter(({ seletores }) => seletores.some(s => s.includes(':hover')))
		expect(abertas.length).toBeGreaterThan(0)
		expect(comHover.length).toBeGreaterThan(0)
		for (const { corpo } of [...abertas, ...comHover]) expect(corpo).not.toContain('var(--bg)')
		for (const { corpo } of abertas) {
			expect(corpo).toContain('background: var(--navy-soft)')
			expect(corpo).toMatch(/color: var\(--navy\)/)
		}
		// hover e aberto têm a mesma especificidade: o aberto vem depois, para o hover não o apagar
		const ultimoHover = Math.max(...comHover.map(r => regras.indexOf(r)))
		const primeiraAberta = Math.min(...abertas.map(r => regras.indexOf(r)))
		expect(primeiraAberta).toBeGreaterThan(ultimoHover)
	})
})
