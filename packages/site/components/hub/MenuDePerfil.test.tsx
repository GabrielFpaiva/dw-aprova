import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { type Perfil, PerfilDoHubContext } from '@/lib/hub/perfil'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao()
const { MenuDePerfil } = await import('./MenuDePerfil')

function menu(perfil: Partial<Perfil>, props: { naGaveta?: boolean } = {}) {
	const lido: Perfil = { id: 'g1', nome: 'Gabriela Ferreira', papel: 'GERENTE', ...perfil }
	return renderToStaticMarkup(
		<PerfilDoHubContext.Provider
			value={{ perfil: lido, carregando: false, erro: false, iniciais: 'GF', recarregar: () => {} }}
		>
			<MenuDePerfil iniciais="GF" abertoDeInicio papel={lido.papel} {...props} />
		</PerfilDoHubContext.Provider>,
	)
}

/**
 * Task 124: o menu do avatar abre com o cabeçalho de quem é (avatar, nome e papel), o "Meu perfil" em destaque e,
 * separado, o grupo "Imobiliária" com os destinos do papel. O "Sair" fecha a lista.
 */
describe('hub · o menu do avatar', () => {
	it('abre com o cabeçalho: avatar, nome e papel', () => {
		const html = menu({})
		expect(html).toMatch(/dwhub-perfil-menu-cabecalho.*>GF<.*Gabriela Ferreira.*Gerente/)
	})

	it('o "Meu perfil" vem logo depois, em destaque, para todo papel', () => {
		for (const papel of ['GERENTE', 'CORRETOR', 'CORRESPONDENTE', 'FINANCEIRO'] as const) {
			const html = menu({ papel })
			expect(html).toMatch(
				/dwhub-perfil-menu-cabecalho.*<\/div><a [^>]*data-destaque="true"[^>]*href="\/dwhub\/perfil"/,
			)
		}
	})

	it('a gerente tem o grupo "Imobiliária", com os destinos dela, e o "Sair" no fim', () => {
		const html = menu({})
		expect(html).toMatch(
			/Meu perfil.*<hr.*role="group" aria-label="Imobiliária".*Auditoria.*Financeiro.*Metas e desempenho.*Configurações.*Pedidos do titular.*<hr.*>Sair</,
		)
	})

	it('quem não é gerente não tem o grupo', () => {
		expect(menu({ papel: 'CORRETOR' })).not.toContain('Imobiliária')
	})

	it('"Alertas por e-mail" saiu do menu', () => {
		expect(menu({})).not.toContain('Alertas por e-mail')
	})

	/** Task 124: o modo corretor da gerente (task 118, passo 3) mudou para as Configurações e o aviso do modo. */
	it('"Atender como corretor" e "Voltar ao modo gerente" não ficam mais no menu', () => {
		for (const html of [
			menu({ podeAtuarComoCorretor: true, noModoCorretor: false }),
			menu({ papel: 'CORRETOR', podeAtuarComoCorretor: true, noModoCorretor: true }),
		]) {
			expect(html).not.toContain('Atender como corretor')
			expect(html).not.toContain('Voltar ao modo gerente')
		}
	})
})

/**
 * Task 124: no celular (a navbar em gaveta), o menu é uma folha que sobe de baixo, com todos os itens à vista, o
 * "Sair" separado no fim, e três jeitos de fechar: o X, o arrasto para baixo pela alça e o toque fora (o fundo).
 */
describe('hub · o menu do avatar na gaveta', () => {
	it('é uma folha com o fundo que fecha, a alça e o X', () => {
		const html = menu({}, { naGaveta: true })
		expect(html).toContain('class="dwhub-perfil-fundo"')
		expect(html).toMatch(/<div class="dwhub-perfil-menu"[^>]*data-folha="true"/)
		expect(html).toContain('class="dwhub-perfil-alca"')
		expect(html).toMatch(/<button[^>]*aria-label="Fechar o menu"/)
	})

	it('no desktop, a caixa flutuante, sem fundo, alça nem X', () => {
		const html = menu({})
		expect(html).not.toContain('dwhub-perfil-fundo')
		expect(html).not.toContain('data-folha')
		expect(html).not.toContain('Fechar o menu')
	})
})
