import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ContaDesativada, rumoDoAviso } from './ContaDesativada'

/**
 * Task 106.9: a tela da conta desativada (C-C11, C-C12). Ela decide pela própria leitura de
 * `/equipe/me` (`lerPerfilSemCache`), sem o redirecionamento do `chamarApi`: ninguém fica no aviso só
 * pela URL com a conta ativa, e o 403 que ela mesma recebe não a recarrega.
 */
describe('conta desativada · para onde a leitura do aviso leva', () => {
	it('403 CONTA_DESATIVADA mostra o aviso com o e-mail da sessão, sem redirecionar', () => {
		expect(rumoDoAviso({ tipo: 'conta-desativada', email: 'marina@dw.test' })).toEqual({
			mostrar: 'desativada',
			email: 'marina@dw.test',
		})
	})

	it('200 (reativada) vai ao Hub', () => {
		expect(rumoDoAviso({ tipo: 'perfil', perfil: {} })).toEqual({ ir: '/dwhub' })
	})

	it('sem sessão ou 401 vai ao login', () => {
		expect(rumoDoAviso({ tipo: 'sem-sessao' })).toEqual({ ir: '/dwhub/login' })
	})

	it('outro erro ou sem rede mostra o aviso com "Tentar de novo"', () => {
		expect(rumoDoAviso({ tipo: 'falha', email: 'marina@dw.test' })).toEqual({
			mostrar: 'falha',
			email: 'marina@dw.test',
		})
	})
})

const nada = () => {}
const render = (props: Partial<ComponentProps<typeof ContaDesativada>> = {}) =>
	renderToStaticMarkup(
		<ContaDesativada
			situacao="desativada"
			email="marina.souza@dwimoveisjp.com.br"
			saindo={false}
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

	for (const situacao of ['desativada', 'falha'] as const)
		it(`saindo (${situacao}), o botão fica em andamento sem o disabled nativo`, () => {
			const html = render({ situacao, saindo: true })
			expect(html).toContain('Saindo…')
			expect(html).toContain('aria-busy="true"')
			expect(html).toContain('aria-disabled="true"')
			expect(html).not.toMatch(/<button[^>]*disabled=""/)
		})

	it('carregando, mostra só "Carregando…"', () => {
		const html = render({ situacao: 'carregando' })
		expect(html).toContain('Carregando…')
		expect(html).not.toContain('Sua conta está desativada')
		expect(html).not.toContain('Não foi possível conferir')
		expect(html).not.toContain('<button')
	})

	it('carregando, não afirma nada sobre a conta', () => {
		const html = render({ situacao: 'carregando', email: null })
		expect(html).not.toContain('Sua conta está desativada')
		expect(html).not.toContain('>Sair<')
	})

	it('sem e-mail na sessão, o aviso de quem entrou não aparece', () => {
		expect(render({ email: null })).not.toContain('Você entrou como')
	})
})
