import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PerfilSemCache } from '../../../lib/hub/api'
import { abrirAviso, ContaDesativada, focaNoTitulo, rumoDoAviso, saidaDoAviso } from './ContaDesativada'

/**
 * Task 106.9: a tela da conta desativada (C-C11, C-C12). Ela decide pela própria leitura de
 * `/equipe/me` (`lerPerfilSemCache`), sem o redirecionamento do `chamarApi`: ninguém fica no aviso só
 * pela URL com a conta ativa, e o 403 que ela mesma recebe não a recarrega.
 */
/** A tela de onde a pessoa veio, pelo `?destino=` do aviso (§4, "Destino depois do login"). */
const DESTINO = '/dwhub/clientes?aba=NOVO'
const LOGIN_COM_DESTINO = '/dwhub/login?destino=%2Fdwhub%2Fclientes%3Faba%3DNOVO'

describe('conta desativada · para onde a leitura do aviso leva', () => {
	it('403 CONTA_DESATIVADA mostra o aviso com o e-mail da sessão, sem redirecionar', () => {
		expect(rumoDoAviso({ tipo: 'conta-desativada', email: 'marina@dw.test' }, DESTINO)).toEqual({
			mostrar: 'desativada',
			email: 'marina@dw.test',
		})
	})

	it('200 (reativada) vai ao destino, e sem destino ao Hub', () => {
		expect(rumoDoAviso({ tipo: 'perfil', perfil: {} }, DESTINO)).toEqual({ ir: DESTINO })
		expect(rumoDoAviso({ tipo: 'perfil', perfil: {} }, '/dwhub')).toEqual({ ir: '/dwhub' })
	})

	it('sem sessão ou 401 vai ao login, com o destino', () => {
		expect(rumoDoAviso({ tipo: 'sem-sessao' }, DESTINO)).toEqual({ ir: LOGIN_COM_DESTINO })
		expect(rumoDoAviso({ tipo: 'sem-sessao' }, '/dwhub')).toEqual({ ir: '/dwhub/login' })
	})

	it('outro erro ou sem rede mostra o aviso com "Tentar de novo"', () => {
		expect(rumoDoAviso({ tipo: 'falha', email: 'marina@dw.test' }, DESTINO)).toEqual({
			mostrar: 'falha',
			email: 'marina@dw.test',
		})
	})
})

/**
 * D-14: confirmada a conta desativada pela leitura do próprio aviso, a sessão local acaba ali. Senão ela
 * seguia viva no navegador, e numa reativação dias depois quem abrisse o Hub naquele computador entrava
 * como a pessoa, sem senha nem segundo fator. O e-mail já veio da sessão, antes de ela acabar.
 */
describe('conta desativada · a sessão ao confirmar o aviso', () => {
	const abrir = async (lido: PerfilSemCache<unknown>, encerrar: () => Promise<unknown> = async () => {}) => {
		let encerradas = 0
		const rumo = await abrirAviso(DESTINO, {
			ler: async () => lido,
			encerrarSessaoLocal: async () => {
				encerradas++
				await encerrar()
			},
		})
		return { rumo, encerradas }
	}

	it('403 CONTA_DESATIVADA encerra a sessão local e mostra o aviso com o e-mail guardado', async () => {
		expect(await abrir({ tipo: 'conta-desativada', email: 'marina@dw.test' })).toEqual({
			rumo: { mostrar: 'desativada', email: 'marina@dw.test' },
			encerradas: 1,
		})
	})

	/**
	 * O auth-js devolve `{ error }` e deixa a sessão no navegador quando a renovação do token falha na rede:
	 * o aviso não fica preso, e o "Sair" encerra a sessão de novo, em vez de confiar que ela já acabou.
	 */
	it('o signOut local que falha não prende o aviso, e o "Sair" encerra a sessão mesmo assim', async () => {
		const { rumo } = await abrir({ tipo: 'conta-desativada', email: 'marina@dw.test' }, async () => {
			throw new Error('storage')
		})
		expect(rumo).toEqual({ mostrar: 'desativada', email: 'marina@dw.test' })
		expect(saidaDoAviso('desativada', DESTINO).encerrarSessao).toBe(true)
	})

	for (const lido of [
		{ tipo: 'falha', email: 'marina@dw.test' },
		{ tipo: 'perfil', perfil: {} },
		{ tipo: 'sem-sessao' },
	] as const)
		it(`"${lido.tipo}" não encerra a sessão`, async () => {
			expect((await abrir(lido)).encerradas).toBe(0)
		})

	it('a leitura que rejeita é falha, sem encerrar a sessão', async () => {
		let encerradas = 0
		const rumo = await abrirAviso(DESTINO, {
			ler: async () => {
				throw new Error('rede')
			},
			encerrarSessaoLocal: async () => {
				encerradas++
			},
		})
		expect(rumo).toEqual({ mostrar: 'falha', email: null })
		expect(encerradas).toBe(0)
	})
})

/**
 * D-17: o aviso é tela de entrada (pode montar sobre a sessão aal1 que outra pessoa deixou no navegador; o
 * guard leva a ele). Pela lista de revisão §4 (#279), o "Sair" de tela de entrada com `?destino=` leva o
 * destino, que é de quem está no teclado (validado por `destinoDepoisDoLogin` e lido com a sessão de quem
 * entra). E o "Sair" sempre encerra a sessão (`sair()` é idempotente sem ela): o `signOut` local do aviso pode
 * ter falhado.
 */
describe('conta desativada · o "Sair" do aviso', () => {
	for (const situacao of ['desativada', 'falha', 'carregando'] as const)
		it(`${situacao}: encerra a sessão e vai ao login com o destino`, () => {
			expect(saidaDoAviso(situacao, DESTINO)).toEqual({ encerrarSessao: true, ir: LOGIN_COM_DESTINO })
			expect(saidaDoAviso(situacao, '/dwhub')).toEqual({ encerrarSessao: true, ir: '/dwhub/login' })
		})
})

const nada = () => {}
const render = (props: Partial<ComponentProps<typeof ContaDesativada>> = {}) =>
	renderToStaticMarkup(
		<ContaDesativada
			situacao="desativada"
			email="marina.souza@dwimoveisjp.com.br"
			emVoo={null}
			aoSair={nada}
			aoTentarDeNovo={nada}
			{...props}
		/>,
	)

describe('conta desativada · a tela', () => {
	it('diz que a conta está desativada, sem o e-mail do Gerente, e de quem é a conta', () => {
		const html = render()
		expect(html).toContain('Sua conta está desativada')
		expect(html).toContain('Fale com o gerente para reativar.')
		expect(html).toContain('Você entrou como')
		expect(html).toContain('marina.souza@dwimoveisjp.com.br')
		expect(html).toContain('Quem libera o acesso é o Gerente da equipe.')
		expect(html).toContain('Com a conta desativada, nenhuma tela do Hub abre.')
	})

	it('tem só o "Sair", sem "Tentar de novo" nem pedido de acesso', () => {
		const html = render()
		expect(html).toContain('>Sair<')
		expect(html).not.toContain('Tentar de novo')
		expect(html).not.toContain('Pedir acesso')
	})

	/**
	 * Decisão da orquestradora (corrige a C-C12): sem a resposta da API, a tela não sabe se a conta está
	 * desativada, e não afirma isso.
	 */
	it('na falha da leitura, não afirma que a conta está desativada', () => {
		const html = render({ situacao: 'falha' })
		expect(html).toContain('Não foi possível conferir a sua conta agora.')
		expect(html).not.toContain('Sua conta está desativada')
		expect(html).not.toContain('Fale com o gerente para reativar.')
	})

	/**
	 * Só `desativada` sabe da desativação: a lateral e o ícone da faixa "Você entrou como" não a afirmam
	 * quando a leitura falhou ou ainda não voltou (C-C12). Com a conta desativada, seguem as do pen (uhLJl).
	 */
	for (const situacao of ['falha', 'carregando'] as const)
		it(`${situacao}: a lateral e o ícone não afirmam a conta desativada`, () => {
			const html = render({ situacao })
			expect(html).not.toContain('Com a conta desativada')
			expect(html).not.toContain('Quem libera o acesso é o Gerente da equipe.')
			expect(html).not.toContain('lucide-user-x')
		})

	it('desativada: a lateral e o ícone são os da conta desativada', () => {
		const html = render()
		expect(html).toContain('Com a conta desativada, nenhuma tela do Hub abre.')
		expect(html).toContain('lucide-user-x')
	})

	/** Um botão por `<button>`: a variante e o rótulo de cada um, na ordem da tela. */
	const botoes = (html: string) =>
		[
			...html.matchAll(
				/<button[^>]*data-slot="botao"[^>]*data-variante="([a-z]+)"[^>]*>(?:(?!<\/button>).)*?([^<>]+)<\/button>/g,
			),
		].map(([, variante, rotulo]) => [variante, rotulo])

	it('na falha da leitura, "Tentar de novo" é o primário e "Sair" o secundário, do catálogo', () => {
		expect(botoes(render({ situacao: 'falha' }))).toEqual([
			['primario', 'Tentar de novo'],
			['secundario', 'Sair'],
		])
	})

	it('com a conta desativada, "Sair" é o primário do catálogo, e o único botão', () => {
		expect(botoes(render())).toEqual([['primario', 'Sair']])
	})

	for (const situacao of ['desativada', 'falha', 'carregando'] as const)
		it(`saindo (${situacao}), o botão fica em andamento sem o disabled nativo`, () => {
			const html = render({ situacao, emVoo: 'sair' })
			expect(html).toContain('Saindo…')
			expect(html).toContain('aria-busy="true"')
			expect(html).toContain('aria-disabled="true"')
			expect(html).not.toMatch(/<button[^>]*disabled=""/)
		})

	/** Cada `<button>` com os atributos de estado e o rótulo. */
	const estados = (html: string) =>
		[...html.matchAll(/<button([^>]*)>(?:(?!<\/button>).)*?([^<>]+)<\/button>/g)].map(
			([, atributos, rotulo]) => ({
				rotulo,
				ocupado: atributos.includes('aria-busy="true"'),
				semAcao: atributos.includes('aria-disabled="true"'),
				nativo: /\sdisabled=""/.test(atributos),
			}),
		)

	/**
	 * §6 e §3: tentar de novo não desmonta o corpo nem os botões. O andamento fica no próprio botão, que
	 * continua na página (o foco não cai no body), e o "Sair" fica sem ação enquanto isso (§3, "Duas ações
	 * da mesma tela em voo").
	 */
	it('tentando de novo, o corpo fica, o botão mostra o andamento e o "Sair" fica sem ação', () => {
		const html = render({ situacao: 'falha', emVoo: 'tentar' })
		expect(html).toContain('Não foi possível conferir a sua conta agora.')
		expect(html).not.toContain('Carregando…')
		expect(estados(html)).toEqual([
			{ rotulo: 'Tentar de novo', ocupado: true, semAcao: true, nativo: false },
			{ rotulo: 'Sair', ocupado: false, semAcao: true, nativo: false },
		])
	})

	it('saindo na falha, o "Tentar de novo" fica sem ação', () => {
		expect(estados(render({ situacao: 'falha', emVoo: 'sair' }))).toEqual([
			{ rotulo: 'Tentar de novo', ocupado: false, semAcao: true, nativo: false },
			{ rotulo: 'Saindo…', ocupado: true, semAcao: true, nativo: false },
		])
	})

	it('sem nada em voo, os dois têm ação', () => {
		expect(estados(render({ situacao: 'falha' }))).toEqual([
			{ rotulo: 'Tentar de novo', ocupado: false, semAcao: false, nativo: false },
			{ rotulo: 'Sair', ocupado: false, semAcao: false, nativo: false },
		])
	})

	it('carregando, mostra "Carregando…" sem afirmar nada sobre a conta, com o "Sair" à vista', () => {
		const html = render({ situacao: 'carregando', email: null })
		expect(html).toContain('Carregando…')
		expect(html).not.toContain('Sua conta está desativada')
		expect(html).not.toContain('Não foi possível conferir')
		expect(html).not.toContain('Tentar de novo')
		expect(botoes(html)).toEqual([['primario', 'Sair']])
	})

	/**
	 * Quando o "Tentar de novo" volta com a conta desativada, o botão em foco some; o foco vai ao título do
	 * aviso, que por isso aceita foco por script (tabIndex -1), sem entrar na ordem do Tab.
	 */
	it('o título aceita foco por script, nas duas situações', () => {
		for (const situacao of ['desativada', 'falha'] as const)
			expect(render({ situacao })).toMatch(/<h1[^>]*tabindex="-1"/)
	})

	it('o foco vai ao título só quando o "Tentar de novo" volta com a conta desativada', () => {
		expect(focaNoTitulo('tentar', 'desativada')).toBe(true)
		expect(focaNoTitulo('tentar', 'falha')).toBe(false)
		expect(focaNoTitulo(null, 'desativada')).toBe(false)
		expect(focaNoTitulo('sair', 'desativada')).toBe(false)
	})

	it('sem e-mail na sessão, o aviso de quem entrou não aparece', () => {
		expect(render({ email: null })).not.toContain('Você entrou como')
	})
})
