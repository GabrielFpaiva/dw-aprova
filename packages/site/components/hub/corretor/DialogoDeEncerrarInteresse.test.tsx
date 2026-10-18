import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeEncerrarInteresse } from './DialogoDeEncerrarInteresse'

/** O `<button>` que contém o texto, para afirmar o `disabled` de cada botão e não de qualquer um. */
const botaoCom = (html: string, texto: string) =>
	(html.match(/<button[\s\S]*?<\/button>/g) ?? []).find(b => b.includes(texto)) ?? ''

describe('corretor · diálogo de encerrar interesse', () => {
	it('diz quem e qual unidade, que sai da fila e não volta, com "Voltar"', () => {
		const html = renderToStaticMarkup(
			<DialogoDeEncerrarInteresse cliente="Ana Souza" unidade="Torre A, 101" />,
		)

		expect(html).toContain('Encerrar interesse')
		expect(html).toContain('Ana Souza · Torre A, 101')
		expect(html).toContain('Não selecionado e não volta')
		expect(html).toContain('registre um interesse novo na página dele')
		expect(html).toContain('>Voltar<')
		expect(html).not.toContain('>Cancelar<')
	})

	it('enviando, o botão gira e diz "Encerrando…"; a recusa aparece', () => {
		const html = renderToStaticMarkup(
			<DialogoDeEncerrarInteresse cliente="Ana" unidade="101" enviando erro="Tente de novo." />,
		)

		expect(html).toContain('aria-busy="true"')
		expect(html).toContain('Encerrando…')
		expect(html).toContain('Tente de novo.')
		const primario = botaoCom(html, 'Encerrando…')
		expect(primario).not.toMatch(/\sdisabled=""/)
		expect(primario).toContain('aria-disabled="true"')
		expect(primario).toContain('aria-busy="true"')
		expect(botaoCom(html, 'Voltar')).toMatch(/\sdisabled=""/)
	})
})
