import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/novo', useRouter: () => ({}) }))
const { NovoCliente } = await import('./NovoCliente')

type Props = ComponentProps<typeof NovoCliente>

const base: Props = {
	iniciais: 'GP',
	valores: {
		nome: 'Ana Paula Santos',
		cpf: '312.884.705-19',
		telefone: '(83) 9 9912-4477',
		email: 'ana.paula.santos@gmail.com',
	},
	estado: { tipo: 'formulario' },
}

const tela = (extra: Partial<Props>) => renderToStaticMarkup(<NovoCliente {...base} {...extra} />)

/**
 * Anexo B, item 9: o Dono cadastrava lendo os textos do corretor. O cliente que ele cadastra vai para
 * o corretor com menos clientes (`CadastrarCliente`), e o `AbrirLead` não é dele.
 */
describe('hub · novo cliente pelo Dono', () => {
	it('o formulário não promete a carteira do Dono nem o lead', () => {
		const html = tela({ doDono: true })
		expect(html).not.toContain('sua carteira')
		expect(html).not.toContain('Oferece abrir um lead')
		expect(html).toContain('Vai para um corretor')
	})

	/** Review da #157: a B14 do Dono desenhava o menu dele sem a aba Leads da task 53. */
	it('o menu do Dono tem Leads', () => {
		expect(tela({ doDono: true })).toContain('href="/dwhub/leads"')
	})

	it('criado, a nota diz para onde o cliente foi', () => {
		const html = tela({ doDono: true, estado: { tipo: 'criado', credito: 'LIBERADO' } })
		expect(html).not.toContain('sua carteira')
		expect(html).toContain('carteira do corretor com menos clientes')
	})

	it('bloqueado, o lead abre na fila do corretor, não na do Dono', () => {
		const html = tela({ doDono: true, estado: { tipo: 'criado', credito: 'BLOQUEADO' } })
		expect(html).not.toContain('na sua fila')
		expect(html).toContain('fila do corretor')
	})

	it('o corretor continua lendo que o cliente é dele', () => {
		expect(tela({})).toContain('Entra na sua carteira')
		expect(tela({ estado: { tipo: 'criado', credito: 'LIBERADO' } })).toContain('já na sua carteira')
		expect(tela({ estado: { tipo: 'criado', credito: 'BLOQUEADO' } })).toContain('na sua fila')
	})

	/** Task 58: o Serasa saiu do fluxo. O formulário e a espera não falam mais de consulta nem de consentimento. */
	it('sem a caixa da consulta do CPF, e o "criando" não consulta o crédito', () => {
		for (const html of [tela({}), tela({ estado: { tipo: 'criando' } })]) {
			expect(html).not.toContain('consulta')
			expect(html).not.toContain('consentimento')
			expect(html).not.toContain('crédito')
		}
	})
})
