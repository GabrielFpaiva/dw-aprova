import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import {
	escolherNoMenu,
	fecharPelaJanela,
	focoAoSairDaLeitura,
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
	 * da lista (`focoDeRetorno`), sem rolar. Com o menu fechado, a linha que sai não mexe no foco.
	 */
	it('o menu fecha quando a linha sai da leitura', () => {
		const focados: unknown[] = []
		const regiao = { focus: (opcoes?: FocusOptions) => focados.push(opcoes) }
		focoAoSairDaLeitura(true, () => regiao)
		expect(focados).toEqual([{ preventScroll: true }])
		focoAoSairDaLeitura(false, () => regiao)
		expect(focados).toHaveLength(1)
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
