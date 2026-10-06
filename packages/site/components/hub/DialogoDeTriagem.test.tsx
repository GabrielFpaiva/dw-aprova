import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeTriagem } from './DialogoDeTriagem'

const dialogo = (p: { triagem: string; descricao: string; enviando?: boolean }) =>
	renderToStaticMarkup(<DialogoDeTriagem subtitulo="Ana Souza" {...p} />)

/** O botão que confirma, pelo rótulo: o `<button …>` que o contém. */
const botao = (html: string, rotulo: string) => {
	const fim = html.indexOf(rotulo)
	return html.slice(html.lastIndexOf('<button', fim), fim)
}

describe('hub · diálogo de triagem (review da #187)', () => {
	/** Carregando não usa `disabled` (#134): o botão desligado tira o foco de dentro do diálogo. */
	it('salvando, o primário gira sem `disabled`', () => {
		const b = botao(dialogo({ triagem: 'NOME_SUJO', descricao: '', enviando: true }), 'Salvando…')
		expect(b).toContain('aria-busy="true"')
		expect(b).not.toMatch(/\sdisabled=""/)
	})

	/**
	 * O limite é do texto aparado, e quem conta é a validação (#129): o `maxLength` nativo cortaria o
	 * colado com espaço em volta antes de a descrição ser aparada.
	 */
	it('a descrição não corta no campo; o limite fica com a validação', () => {
		expect(dialogo({ triagem: 'OUTRO', descricao: '' })).not.toContain('maxLength')
		expect(dialogo({ triagem: 'OUTRO', descricao: '' }).toLowerCase()).not.toContain('maxlength')
		const longa = botao(dialogo({ triagem: 'OUTRO', descricao: 'x'.repeat(501) }), 'Salvar triagem')
		expect(longa).toMatch(/\sdisabled=""/)
	})

	/** Alterações de 06/10: o CPF vem em linha própria, com o botão que o copia. */
	it('com CPF, mostra o número e o "Copiar CPF"; sem CPF, nada disso', () => {
		const com = renderToStaticMarkup(
			<DialogoDeTriagem subtitulo="Ana Souza" cpf="123.318.123-45" triagem="" descricao="" />,
		)
		expect(com).toContain('123.318.123-45')
		expect(com).toContain('aria-label="Copiar CPF"')
		expect(dialogo({ triagem: '', descricao: '' })).not.toContain('Copiar CPF')
	})
})
