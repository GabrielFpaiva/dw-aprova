import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { efeitoDoClique, Tabela } from './Tabela'

const colunas = [{ rotulo: 'NOME', destaque: true }, { rotulo: 'CPF' }, { rotulo: 'AÇÕES' }]

/** As três formas de célula que as dez telas usam: texto puro, `<a>` do nome e `<button>` de ação. */
const celulas = [
	<a key="nome" className="dwhub-celula-link" href="/dwhub/clientes/1">
		Ana Lima
	</a>,
	'123.456.789-00',
	<button key="acao" type="button">
		Bloquear
	</button>,
]

/** Um alvo de clique: `closest` responde como o DOM, pelo que o clique atravessou até a linha. */
function alvo(dentroDe: 'a' | 'button' | null) {
	return { closest: (seletor: string) => (dentroDe && seletor.split(', ').includes(dentroDe) ? {} : null) }
}
const clique = (
	dentroDe: 'a' | 'button' | null,
	teclas: Partial<Record<'ctrlKey' | 'metaKey', boolean>> & { button?: number } = {},
) => ({
	target: alvo(dentroDe),
	defaultPrevented: false,
	ctrlKey: false,
	metaKey: false,
	shiftKey: false,
	...teclas,
})

describe('hub · Tabela', () => {
	it('com href, a linha vira clicável e o <a> do nome continua lá', () => {
		const html = renderToStaticMarkup(
			<Tabela colunas={colunas} linhas={[{ id: '1', href: '/dwhub/clientes/1', celulas }]} />,
		)
		expect(html).toContain('data-clicavel=""')
		expect(html).toContain('href="/dwhub/clientes/1"')
	})

	/** É o que protege Equipe, Unidades, Leads e Leads para recuperar de herdar a pista de clique. */
	it('sem href, a linha não vira clicável nem ganha alvo de foco', () => {
		const html = renderToStaticMarkup(<Tabela colunas={colunas} linhas={[{ id: '1', celulas }]} />)
		expect(html).not.toContain('data-clicavel')
		expect(html).not.toContain('tabindex')
	})

	it('a linha clicável não duplica o alvo de foco do link do nome', () => {
		const html = renderToStaticMarkup(
			<Tabela colunas={colunas} linhas={[{ id: '1', href: '/dwhub/clientes/1', celulas }]} />,
		)
		expect(html).not.toContain('tabindex')
	})

	it('clique no espaço vazio abre o registro', () => {
		expect(efeitoDoClique(clique(null))).toBe('abrir')
	})

	it('clique num botão de ação da linha não navega', () => {
		expect(efeitoDoClique(clique('button'))).toBe('nada')
	})

	/** O `<a>` cuida de si: clique, Ctrl/Cmd+clique e "abrir em nova aba" são do navegador. */
	it('clique num link da linha fica com o link', () => {
		expect(efeitoDoClique(clique('a'))).toBe('nada')
		expect(efeitoDoClique(clique('a', { ctrlKey: true }))).toBe('nada')
	})

	it('Ctrl/Cmd+clique no espaço vazio abre em nova aba', () => {
		expect(efeitoDoClique(clique(null, { ctrlKey: true }))).toBe('abrir-em-nova-aba')
		expect(efeitoDoClique(clique(null, { metaKey: true }))).toBe('abrir-em-nova-aba')
	})

	/** O clique do meio chega como `auxclick`, com `button` 1: é o "abrir em nova aba" do mouse. */
	it('clique do meio no espaço vazio abre em nova aba', () => {
		expect(efeitoDoClique(clique(null, { button: 1 }))).toBe('abrir-em-nova-aba')
	})

	it('clique do meio no link fica com o link, que já abre a aba sozinho', () => {
		expect(efeitoDoClique(clique('a', { button: 1 }))).toBe('nada')
	})

	/** O botão direito abre o menu de contexto; o da frente e o de trás do mouse são do histórico. */
	it('outros botões do mouse não navegam', () => {
		expect(efeitoDoClique(clique(null, { button: 2 }))).toBe('nada')
		expect(efeitoDoClique(clique(null, { button: 3 }))).toBe('nada')
	})

	it('arrastar para selecionar texto não navega', () => {
		expect(efeitoDoClique(clique(null), '123.456.789-00')).toBe('nada')
	})
})

describe('hub · Tabela vazia', () => {
	it('sem linhas, mostra a frase do vazio abaixo do cabeçalho', () => {
		const html = renderToStaticMarkup(
			<Tabela colunas={colunas} linhas={[]} vazio="Nenhum cliente na sua carteira ainda." />,
		)
		expect(html).toContain('NOME')
		expect(html).toContain('Nenhum cliente na sua carteira ainda.')
		expect(html).toContain('dwhub-vazio')
	})

	it('com linhas, a frase não aparece', () => {
		const html = renderToStaticMarkup(
			<Tabela
				colunas={colunas}
				linhas={[{ id: '1', celulas }]}
				vazio="Nenhum cliente na sua carteira ainda."
			/>,
		)
		expect(html).not.toContain('Nenhum cliente')
	})
})
