import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeEncerrarLead } from './DialogoDeEncerrarLead'

/** O `<button>` que contém o texto, para afirmar o `disabled` de cada botão e não de qualquer um. */
const botaoCom = (html: string, texto: string) =>
	(html.match(/<button[\s\S]*?<\/button>/g) ?? []).find(b => b.includes(texto)) ?? ''

describe('corretor · B03.1 · diálogo de encerrar lead', () => {
	it('pergunta pelo nome, mostra o CPF e diz para onde o lead vai, com "Cancelar" e "Encerrar"', () => {
		const html = renderToStaticMarkup(
			<DialogoDeEncerrarLead nome="Ana Paula Moreira" detalhe="CPF •••.318.•••-••" />,
		)

		expect(html).toContain('Encerrar o lead de Ana Paula Moreira?')
		expect(html).toContain('CPF •••.318.•••-••')
		expect(html).toContain('Ele sai da fila de contato como Sem possibilidade. Você pode reabrir depois.')
		expect(html).toContain('>Cancelar<')
		expect(botaoCom(html, '>Encerrar<')).toContain('data-variante="destrutivo"')
		expect(html).toContain('role="dialog"')
		expect(html).toContain('data-tom="danger"')
	})

	it('enviando, o primário gira sem disabled nativo, o Cancelar desliga e a recusa aparece', () => {
		const html = renderToStaticMarkup(
			<DialogoDeEncerrarLead nome="Ana" detalhe="CPF •••" enviando erro="Tente de novo." />,
		)

		expect(html).toContain('Encerrando…')
		expect(html).toContain('Tente de novo.')
		expect(html).toContain('role="alert"')
		const primario = botaoCom(html, 'Encerrando…')
		expect(primario).not.toMatch(/\sdisabled=""/)
		expect(primario).toContain('aria-disabled="true"')
		expect(primario).toContain('aria-busy="true"')
		expect(botaoCom(html, 'Cancelar')).toMatch(/\sdisabled=""/)
	})

	it('parado, nenhum botão desliga', () => {
		const html = renderToStaticMarkup(<DialogoDeEncerrarLead nome="Ana" detalhe="CPF •••" />)
		expect(html).not.toMatch(/\sdisabled=""/)
		expect(html).not.toContain('aria-busy')
	})
})
