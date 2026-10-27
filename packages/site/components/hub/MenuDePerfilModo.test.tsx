import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { type Perfil, PerfilDoHubContext } from '@/lib/hub/perfil'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao()
const { MenuDePerfil } = await import('./MenuDePerfil')

/**
 * Task 118, passo 3 (C-11): a gerente troca de modo pelo menu do avatar. O item sai do perfil do layout
 * (`podeAtuarComoCorretor`, `noModoCorretor`); a API de antes não manda os campos, e o item não aparece.
 */
function menu(perfil: Partial<Perfil>, props: { naGaveta?: boolean; itens?: [] } = {}) {
	const lido: Perfil = { id: 'g1', nome: 'Gerente', papel: 'GERENTE', ...perfil }
	return renderToStaticMarkup(
		<PerfilDoHubContext.Provider
			value={{ perfil: lido, carregando: false, erro: false, iniciais: 'GE', recarregar: () => {} }}
		>
			<MenuDePerfil iniciais="GE" abertoDeInicio papel={lido.papel} {...props} />
		</PerfilDoHubContext.Provider>,
	)
}

describe('hub · o modo corretor no menu do avatar', () => {
	it('fora do modo, a gerente vê "Atender como corretor", um botão acima do Sair', () => {
		const html = menu({ podeAtuarComoCorretor: true, noModoCorretor: false })
		expect(html).toMatch(
			/<button type="button" class="dwhub-perfil-item"[^>]*>.*Atender como corretor<\/button>.*>Sair</,
		)
		expect(html).not.toContain('Voltar ao modo gerente')
	})

	it('no modo, "Voltar ao modo gerente"', () => {
		const html = menu({ papel: 'CORRETOR', podeAtuarComoCorretor: true, noModoCorretor: true })
		expect(html).toContain('Voltar ao modo gerente')
		expect(html).not.toContain('Atender como corretor')
	})

	it('sem os campos (a API de antes) ou de quem não é gerente, nenhum item', () => {
		for (const html of [
			menu({}),
			menu({ papel: 'CORRETOR', podeAtuarComoCorretor: false, noModoCorretor: false }),
		]) {
			expect(html).not.toContain('Atender como corretor')
			expect(html).not.toContain('Voltar ao modo gerente')
		}
	})

	it('na gaveta, o item sozinho ainda abre o menu', () => {
		const html = menu({ podeAtuarComoCorretor: true, noModoCorretor: false }, { naGaveta: true, itens: [] })
		expect(html).toContain('aria-expanded="true"')
		expect(html).toContain('Atender como corretor')
	})
})
