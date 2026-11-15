import { describe, expect, it } from 'bun:test'
import { UserPlus } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { type Perfil, PerfilDoHubContext } from '@/lib/hub/perfil'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub' })
const { Navbar } = await import('./Navbar')

function navbar(papel: Perfil['papel'], comAcao = false) {
	return renderToStaticMarkup(
		<PerfilDoHubContext.Provider
			value={{
				perfil: { id: 'p1', nome: 'Ana Lima', papel },
				carregando: false,
				erro: false,
				iniciais: 'AL',
				recarregar: () => {},
			}}
		>
			<Navbar
				ativa="visao-geral"
				iniciais="AL"
				notificacoes={{ naoLidas: 0 }}
				buscaGlobal={{ papel: 'GERENTE', buscar: async () => ({}) as never }}
				acao={comAcao ? { rotulo: 'Novo lead', icone: UserPlus, aoClicar: () => {} } : undefined}
			/>
		</PerfilDoHubContext.Provider>,
	)
}

/**
 * Task 124: a navbar é só navegação, busca, sino, engrenagem e avatar. As Configurações saíram do menu do avatar e
 * viraram a engrenagem ao lado do sino, só da gerente; a ação da tela saiu da barra e é o botão flutuante.
 */
describe('hub · a navbar da task 124', () => {
	it('a gerente tem a engrenagem das Configurações ao lado do sino', () => {
		expect(navbar('GERENTE')).toMatch(
			/class="dwhub-notificacoes".*<a class="dwhub-navbar-configuracoes" data-slot="configuracoes" aria-label="Configurações" href="\/dwhub\/regras"/,
		)
	})

	it('os outros papéis, e a gerente no modo corretor (papel CORRETOR), não têm', () => {
		for (const papel of ['CORRETOR', 'CORRESPONDENTE', 'FINANCEIRO'] as const)
			expect(navbar(papel)).not.toContain('dwhub-navbar-configuracoes')
	})

	it('a ação da tela fica fora da barra, como o botão flutuante', () => {
		const html = navbar('CORRETOR', true)
		const barra = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'))
		expect(barra).not.toContain('Novo lead')
		expect(html.slice(html.indexOf('</nav>'))).toContain('class="dwhub-botao dwhub-botao-flutuante"')
	})
})
