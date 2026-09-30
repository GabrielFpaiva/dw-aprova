import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ConvidarUsuario, ReenviarConvite } from './ConviteDaEquipe'

const semCorretor = { creci: '', whatsapp: '', cpf: '' }
const vazio = { nome: '', email: '', papel: '', ...semCorretor }
const preenchido = {
	nome: 'Ana Souza',
	email: 'ana@dwimoveisjp.com.br',
	papel: 'CORRESPONDENTE',
	...semCorretor,
}
const corretor = {
	...preenchido,
	papel: 'CORRETOR',
	creci: 'CRECI-PB 12345-F',
	whatsapp: '(83) 9 9912-4477',
	cpf: '529.982.247-25',
}

describe('hub · D03 convidar usuário', () => {
	it('pede nome, e-mail e os quatro perfis internos (o financeiro desde a task 69)', () => {
		const html = renderToStaticMarkup(<ConvidarUsuario valores={vazio} />)

		expect(html).toContain('Convidar usuário')
		expect(html).toContain('Nome')
		expect(html).toContain('E-mail')
		expect(html).toContain('>Corretor<')
		expect(html).toContain('>Correspondente<')
		expect(html).toContain('>Gerente<')
		expect(html).toContain('>Financeiro<')
		expect(html).not.toContain('Cliente')
	})

	it('vazio, não deixa enviar', () => {
		const html = renderToStaticMarkup(<ConvidarUsuario valores={vazio} />)

		expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Enviar convite/)
	})

	it('preenchido, deixa enviar', () => {
		const html = renderToStaticMarkup(<ConvidarUsuario valores={preenchido} />)

		expect(html).not.toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Enviar convite/)
	})

	it('só o corretor pede CRECI, WhatsApp e CPF', () => {
		expect(renderToStaticMarkup(<ConvidarUsuario valores={preenchido} />)).not.toContain('CRECI')
		const html = renderToStaticMarkup(<ConvidarUsuario valores={corretor} />)
		expect(html).toContain('CRECI')
		expect(html).toContain('WhatsApp')
		expect(html).toContain('CPF')
		expect(html).toContain('value="529.982.247-25"')
	})

	it('corretor sem os três não deixa enviar; com os três, deixa', () => {
		const botaoDesligado = /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Enviar convite/
		expect(renderToStaticMarkup(<ConvidarUsuario valores={{ ...corretor, cpf: '' }} />)).toMatch(
			botaoDesligado,
		)
		expect(renderToStaticMarkup(<ConvidarUsuario valores={corretor} />)).not.toMatch(botaoDesligado)
	})

	it('diz o que está errado no CPF digitado', () => {
		const html = renderToStaticMarkup(<ConvidarUsuario valores={{ ...corretor, cpf: '529.982.247-26' }} />)

		expect(html).toContain('CPF inválido. Confira os números.')
		expect(html).toContain('aria-invalid="true"')
	})

	it('enviando, trava o botão e diz o que está fazendo', () => {
		const html = renderToStaticMarkup(<ConvidarUsuario valores={preenchido} enviando />)

		expect(html).toContain('Enviando…')
	})

	it('mostra a recusa da API', () => {
		const html = renderToStaticMarkup(
			<ConvidarUsuario valores={preenchido} erro="Este e-mail já é de alguém da equipe." />,
		)

		expect(html).toContain('role="alert"')
		expect(html).toContain('Este e-mail já é de alguém da equipe.')
	})
})

describe('hub · D03 reenviar convite', () => {
	it('diz para quem vai e que o link anterior deixa de valer', () => {
		const html = renderToStaticMarkup(<ReenviarConvite nome="Ana Souza" email="ana@dwimoveisjp.com.br" />)

		expect(html).toContain('Reenviar convite')
		expect(html).toContain('ana@dwimoveisjp.com.br')
		expect(html).toContain('O link do e-mail anterior deixa de valer')
	})
})
