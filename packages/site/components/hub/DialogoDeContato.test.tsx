import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeContato, dadosDoContato } from './DialogoDeContato'

const dialogo = (temEmail: boolean) =>
	renderToStaticMarkup(<DialogoDeContato temEmail={temEmail} subtitulo="Maria Souza" />)

describe('hub · diálogo de editar contato (task 29)', () => {
	it('sem e-mail no cadastro, explica que o app precisa dele', () => {
		expect(dialogo(false)).toContain('O app manda o código de acesso para este e-mail')
	})

	it('com e-mail, avisa que trocar desconecta o app', () => {
		expect(dialogo(true)).toContain('desconecta o app do cliente')
	})

	it('tem os dois campos e o botão Salvar contato', () => {
		const html = dialogo(false)
		expect(html).toContain('>E-mail<')
		expect(html).toContain('>Telefone<')
		expect(html).toContain('Salvar contato')
	})

	it('nasce sem nada preenchido, e o salvar fica desabilitado', () => {
		const html = dialogo(false)
		const fim = html.indexOf('Salvar contato')
		expect(html.slice(html.lastIndexOf('<button', fim), fim)).toContain('disabled')
	})

	it('salva só o que foi preenchido, sem espaços nas pontas', () => {
		expect(dadosDoContato(' maria@gmail.com ', '')).toEqual({ email: 'maria@gmail.com' })
		expect(dadosDoContato('', ' 83999990000 ')).toEqual({ telefone: '83999990000' })
		expect(dadosDoContato('  ', '')).toEqual({})
	})
})
