import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ConvidarUsuario, LinkDoConvite, ReenviarConvite } from './ConviteDaEquipe'

const vazio = { nome: '', email: '', papel: '' }
const preenchido = { nome: 'Ana Souza', email: 'ana@dwimoveisjp.com.br', papel: 'CORRESPONDENTE' }
const corretor = { ...preenchido, papel: 'CORRETOR' }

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

	/** Alterações de 06/10: nenhum perfil pede CRECI, WhatsApp ou CPF; o corretor os informa ao aceitar. */
	it('nem o corretor pede CRECI, WhatsApp ou CPF: só nome, e-mail e perfil', () => {
		const html = renderToStaticMarkup(<ConvidarUsuario valores={corretor} />)

		expect(html).not.toContain('CRECI')
		expect(html).not.toContain('WhatsApp')
		expect(html).not.toContain('CPF')
		expect(html).not.toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Enviar convite/)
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

describe('hub · D03 link do convite (08/10)', () => {
	const link = 'https://www.dwimoveisjp.com.br/dwhub/convite/abc?email=ana%40dw.com&nome=Ana'

	it('mostra o link para copiar e diz que o e-mail saiu', () => {
		const html = renderToStaticMarkup(
			<LinkDoConvite nome="Ana" email="ana@dw.com" link={link} emailEnviado />,
		)

		expect(html).toContain(`value="${link.replace(/&/g, '&amp;')}"`)
		expect(html).toContain('Copiar link')
		expect(html).toContain('enviado para ana@dw.com')
	})

	it('sem o e-mail, avisa que o link é o único caminho', () => {
		const html = renderToStaticMarkup(
			<LinkDoConvite nome="Ana" email="ana@dw.com" link={link} emailEnviado={false} />,
		)

		expect(html).toContain('O e-mail não saiu')
	})

	it('depois de copiar, o botão confirma', () => {
		const html = renderToStaticMarkup(
			<LinkDoConvite nome="Ana" email="ana@dw.com" link={link} emailEnviado copiado />,
		)

		expect(html).toContain('Link copiado')
	})
})
