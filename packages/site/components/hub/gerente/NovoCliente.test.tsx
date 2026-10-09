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
		estadoCivil: 'UNIAO_ESTAVEL',
		primeiroImovel: 'NAO',
	},
	estado: { tipo: 'formulario' },
}

const tela = (extra: Partial<Props>) => renderToStaticMarkup(<NovoCliente {...base} {...extra} />)

/**
 * Anexo B, item 9: o Gerente cadastrava lendo os textos do corretor. O cliente que ele cadastra entra na
 * fila de leads, sem corretor (`CadastrarCliente`, task 60), e o `AbrirLead` não é dele.
 */
describe('hub · novo cliente pelo Gerente', () => {
	it('o formulário não promete a carteira do Gerente nem o lead', () => {
		const html = tela({ doGerente: true })
		expect(html).not.toContain('sua carteira')
		expect(html).not.toContain('Oferece abrir um lead')
		expect(html).toContain('Entra na fila de leads')
		expect(html).not.toContain('menos clientes')
	})

	/** Review da #157: a B14 do Gerente desenhava o menu dele sem a aba Leads da task 53. */
	it('o menu do Gerente tem Leads', () => {
		expect(tela({ doGerente: true })).toContain('href="/dwhub/leads"')
	})

	it('criado, a nota diz para onde o cliente foi', () => {
		const html = tela({ doGerente: true, estado: { tipo: 'criado', credito: 'LIBERADO' } })
		expect(html).not.toContain('sua carteira')
		expect(html).toContain('na fila de leads, esperando um corretor')
	})

	it('bloqueado, o lead abre na fila do corretor, não na do Gerente', () => {
		const html = tela({ doGerente: true, estado: { tipo: 'criado', credito: 'BLOQUEADO' } })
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

/** Task 57: o estado civil é declarado no cadastro, com um select do catálogo. */
describe('hub · novo cliente · estado civil', () => {
	it('o select tem as cinco opções em português e mostra o escolhido', () => {
		const html = tela({})
		expect(html).toContain('Estado civil')
		for (const rotulo of ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Viúvo(a)'])
			expect(html).toContain(rotulo)
		expect(html).toMatch(/<option value="UNIAO_ESTAVEL" selected="">/)
	})

	it('sem escolha, o erro vai embaixo do campo e a pendência entra na lista', () => {
		const html = tela({
			valores: { ...base.valores, estadoCivil: '' },
			estado: {
				tipo: 'invalido',
				erros: { estadoCivil: { mensagem: 'Escolha o estado civil.', pendencia: 'Estado civil em branco' } },
			},
		})
		expect(html).toContain('Escolha o estado civil.')
		expect(html).toContain('Estado civil em branco')
		expect(html).toContain('aria-invalid="true"')
	})
})

/** Task 84 (reunião de 08/10): "É o primeiro imóvel do cliente?", obrigatório no cadastro. */
describe('hub · novo cliente · primeiro imóvel', () => {
	it('a pergunta tem Sim e Não e mostra a resposta escolhida', () => {
		const html = tela({})
		expect(html).toContain('É o primeiro imóvel do cliente?')
		expect(html).toMatch(/<option value="SIM">Sim<\/option>/)
		expect(html).toMatch(/<option value="NAO" selected="">Não<\/option>/)
	})

	it('sem resposta, o erro vai embaixo do campo e a pendência entra na lista', () => {
		const html = tela({
			valores: { ...base.valores, primeiroImovel: '' },
			estado: {
				tipo: 'invalido',
				erros: {
					primeiroImovel: {
						mensagem: 'Responda se é o primeiro imóvel.',
						pendencia: 'Primeiro imóvel em branco',
					},
				},
			},
		})
		expect(html).toContain('Responda se é o primeiro imóvel.')
		expect(html).toContain('Primeiro imóvel em branco')
		expect(html).toContain('aria-invalid="true"')
	})
})
