import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeContato, dadosDoContato, errosDoContato } from './DialogoDeContato'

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

	it('recusa o e-mail que o Zod da API recusaria, e o telefone fora de 10 ou 11 dígitos', () => {
		expect(errosDoContato('marcos..vieira@example.com', '').email).toBe(
			'E-mail inválido. Confira o endereço.',
		)
		expect(errosDoContato('marcos@example.c', '').email).toBeDefined()
		expect(errosDoContato('', '(83) 9999-000').telefone).toBe('Telefone incompleto. Inclua o DDD.')
		expect(errosDoContato('', '+55 83 99999-0000').telefone).toBe(
			'Telefone longo demais. Use o DDD e o número.',
		)
		expect(errosDoContato('maria@gmail.com', '(83) 99999-0000')).toEqual({
			email: undefined,
			telefone: undefined,
		})
	})

	it('campo em branco não é erro: ele só não muda', () => {
		expect(errosDoContato('', '')).toEqual({ email: undefined, telefone: undefined })
	})

	it('salvando, os campos ficam só leitura, sem disabled (o foco fica no diálogo)', () => {
		const html = renderToStaticMarkup(<DialogoDeContato temEmail subtitulo="Maria Souza" enviando />)
		const inputs = html.match(/<input[^>]*>/g) ?? []
		expect(inputs).toHaveLength(2)
		for (const input of inputs) {
			expect(input).toContain('readOnly')
			expect(input).not.toMatch(/\sdisabled/)
		}
	})
})
