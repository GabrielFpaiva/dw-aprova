import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { BuscaGlobalLida } from '@/lib/hub/buscaGlobal'
import { PerfilDoHubContext } from '@/lib/hub/perfil'
import { BuscaGlobal } from './BuscaGlobal'
import { Navbar } from './Navbar'

const vazio = { itens: [], temMais: false }
const RESULTADO: BuscaGlobalLida = {
	clientes: {
		itens: [
			{ id: 'c1', nome: 'Ana Paula Santos', cpf: '•••.482.•••-••', unidade: null, corretor: 'Marina Souza' },
		],
		temMais: false,
	},
	negociacoes: vazio,
	processos: vazio,
}

const pronto = (resultado: BuscaGlobalLida) => ({
	termo: 'ana',
	estado: { estado: 'pronto' as const, termo: 'ana', resultado },
})

describe('hub · G01 busca global', () => {
	it('é um combobox que controla uma lista de opções agrupadas', () => {
		const html = renderToStaticMarkup(<BuscaGlobal papel="GERENTE" inicial={pronto(RESULTADO)} />)
		const lista = html.match(/aria-controls="([^"]+)"/)?.[1]
		expect(html).toContain('role="combobox"')
		expect(html).toContain('aria-expanded="true"')
		expect(html).toContain(`id="${lista}" role="listbox"`)
		expect(html).toMatch(/role="group" aria-labelledby="[^"]+"/)
		expect(html).toMatch(/role="option"[^>]*aria-selected="false"/)
		expect(html).toContain('Ana Paula Santos')
		expect(html).toContain('CPF •••.482.•••-•• · Marina Souza')
	})

	it('o vazio diz o termo e, para quem tem recorte, onde a busca olha', () => {
		const semNada = { clientes: vazio, negociacoes: vazio, processos: vazio }
		const doCorretor = renderToStaticMarkup(<BuscaGlobal papel="CORRETOR" inicial={pronto(semNada)} />)
		const doGerente = renderToStaticMarkup(<BuscaGlobal papel="GERENTE" inicial={pronto(semNada)} />)
		expect(doCorretor).toContain('Nenhum resultado para “ana”.')
		expect(doCorretor).toContain('A busca olha só a sua carteira.')
		expect(doGerente).not.toContain('A busca olha')
	})

	it('o erro oferece tentar de novo', () => {
		const html = renderToStaticMarkup(
			<BuscaGlobal papel="CORRETOR" inicial={{ termo: 'ana', estado: { estado: 'erro', termo: 'ana' } }} />,
		)
		expect(html).toContain('Não foi possível buscar agora.')
		expect(html).toContain('Tentar de novo')
	})

	it('anuncia o resultado sem ocupar o papel de status, que é do aviso de cada tela', () => {
		const html = renderToStaticMarkup(<BuscaGlobal papel="GERENTE" inicial={pronto(RESULTADO)} />)
		expect(html).toContain('aria-live="polite"')
		expect(html).not.toContain('role="status"')
	})

	it('fechada, a lista não aparece e o combobox diz que não está expandido', () => {
		const html = renderToStaticMarkup(<BuscaGlobal papel="CORRETOR" />)
		expect(html).toContain('aria-expanded="false"')
		expect(html).toMatch(/class="dwhub-busca-global-painel" hidden/)
	})
})

describe('hub · a navbar e a busca global', () => {
	const perfil = { id: 'u1', nome: 'Marina Souza', papel: 'CORRETOR' as const }

	it('com o perfil do layout, a navbar mostra a busca do papel', () => {
		const html = renderToStaticMarkup(
			<PerfilDoHubContext.Provider
				value={{ perfil, carregando: false, erro: false, iniciais: 'MS', recarregar: () => {} }}
			>
				<Navbar iniciais="MS" />
			</PerfilDoHubContext.Provider>,
		)
		expect(html).toContain('data-slot="busca-global"')
	})

	it('sem perfil (a story de uma tela), a navbar sai sem a busca', () => {
		expect(renderToStaticMarkup(<Navbar iniciais="MS" />)).not.toContain('data-slot="busca-global"')
	})
})
