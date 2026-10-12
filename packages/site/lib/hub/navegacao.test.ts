import { afterEach, describe, expect, it } from 'bun:test'
import {
	anotarTela,
	chegouPeloRouter,
	type Navegador,
	navegar,
	registrarNavegador,
	relerLeituras,
} from './navegacao'

function navegadorDeTeste() {
	const idas: string[] = []
	const navegador: Navegador = {
		push: (href, opcoes) => idas.push(`push ${href}${opcoes?.scroll === false ? ' sem rolar' : ''}`),
		replace: (href, opcoes) => idas.push(`replace ${href}${opcoes?.scroll === false ? ' sem rolar' : ''}`),
	}
	return { navegador, idas }
}

/** O `window.location` que o fallback usa, sem DOM: só anota para onde iria. */
function locationDeTeste() {
	const idas: string[] = []
	const anterior = (globalThis as { window?: unknown }).window
	;(globalThis as { window?: unknown }).window = {
		location: {
			assign: (href: string) => idas.push(`assign ${href}`),
			replace: (href: string) => idas.push(`replace ${href}`),
		},
	}
	return {
		idas,
		desfazer: () => {
			;(globalThis as { window?: unknown }).window = anterior
		},
	}
}

describe('hub · navegar sem recarregar a página', () => {
	let desfazer: (() => void)[] = []
	afterEach(() => {
		for (const d of desfazer) d()
		desfazer = []
	})

	it('com o router do Hub registrado, troca de tela pelo router', () => {
		const { navegador, idas } = navegadorDeTeste()
		desfazer.push(registrarNavegador(navegador))
		navegar('/dwhub/clientes/c1')
		navegar('/dwhub/login', { substituir: true })
		expect(idas).toEqual(['push /dwhub/clientes/c1', 'replace /dwhub/login'])
	})

	/**
	 * Task 20: trocar um filtro ou digitar na busca troca só a consulta da URL, na mesma tela. A rolagem
	 * não pode voltar ao topo a cada letra.
	 */
	it('a troca de filtro substitui sem rolar a página', () => {
		const { navegador, idas } = navegadorDeTeste()
		desfazer.push(registrarNavegador(navegador))
		navegar('/dwhub/clientes?busca=Ana', { substituir: true, rolar: false })
		expect(idas).toEqual(['replace /dwhub/clientes?busca=Ana sem rolar'])
	})

	/**
	 * Review da #247: a troca de página (task 42) empilha e pede para não rolar. O `push` ignorava o
	 * `rolar: false` calado, e o Anterior/Próxima levava ao topo, longe do botão que tinha o foco.
	 */
	it('a troca que empilha também respeita o não rolar', () => {
		const { navegador, idas } = navegadorDeTeste()
		desfazer.push(registrarNavegador(navegador))
		navegar('/dwhub/clientes?pagina=2', { rolar: false })
		navegar('/dwhub/clientes/c1')
		expect(idas).toEqual(['push /dwhub/clientes?pagina=2 sem rolar', 'push /dwhub/clientes/c1'])
	})

	it('sem router (story, fora do layout do Hub), cai no carregamento da página', () => {
		const location = locationDeTeste()
		desfazer.push(location.desfazer)
		navegar('/dwhub/clientes/c1')
		navegar('/dwhub/login', { substituir: true })
		expect(location.idas).toEqual(['assign /dwhub/clientes/c1', 'replace /dwhub/login'])
	})

	it('desregistrar só tira o próprio router, não um que entrou depois', () => {
		const primeiro = navegadorDeTeste()
		const segundo = navegadorDeTeste()
		const tirarPrimeiro = registrarNavegador(primeiro.navegador)
		desfazer.push(registrarNavegador(segundo.navegador))
		tirarPrimeiro()
		navegar('/dwhub')
		expect(primeiro.idas).toEqual([])
		expect(segundo.idas).toEqual(['push /dwhub'])
	})
})

describe('hub · reler antes de navegar depois de uma escrita', () => {
	it('grava no cache o que a API devolveu, sem disparar outra leitura', async () => {
		const gravados: [string, unknown, unknown][] = []
		await relerLeituras(
			['/hub/admin/imoveis/e1', '/hub/admin/clientes/c1'],
			async caminho => ({ de: caminho }),
			async (chave, dado, opcoes) => {
				gravados.push([chave, await dado, opcoes])
			},
		)
		expect(gravados).toEqual([
			['/hub/admin/imoveis/e1', { de: '/hub/admin/imoveis/e1' }, { revalidate: false }],
			['/hub/admin/clientes/c1', { de: '/hub/admin/clientes/c1' }, { revalidate: false }],
		])
	})

	/** A escrita já deu certo: uma releitura que falha não pode prender a pessoa na tela. */
	it('uma releitura que falha não impede a navegação', async () => {
		await expect(
			relerLeituras(
				['/hub/admin/imoveis/e1'],
				async () => {
					throw new Error('500')
				},
				async (_chave, dado) => {
					await dado
				},
			),
		).resolves.toBeUndefined()
	})
})

describe('hub · a tela chegou pelo router (o Voltar da G06)', () => {
	/**
	 * A G06 aberta direto pelo endereço, depois outra tela, e o Voltar do navegador de volta à G06: o
	 * que há antes dela no histórico é o que havia antes da página, talvez outro site. Ter havido uma
	 * troca de tela não basta para o "voltar" ser do Hub.
	 */
	it('a primeira tela da página não chegou pelo router, mesmo depois de outras trocas', () => {
		anotarTela('/dwhub/em-construcao/iniciar-negociacao-pelo-estoque')
		anotarTela('/dwhub/clientes')
		anotarTela('/dwhub/em-construcao/iniciar-negociacao-pelo-estoque')
		expect(chegouPeloRouter('/dwhub/em-construcao/iniciar-negociacao-pelo-estoque')).toBe(false)
		expect(chegouPeloRouter('/dwhub/clientes')).toBe(true)
		expect(chegouPeloRouter('/dwhub/em-construcao/outra')).toBe(true)
	})
})
