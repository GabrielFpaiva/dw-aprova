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
		consentimento: true,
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
