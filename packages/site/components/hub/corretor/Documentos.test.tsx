import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { Padrao } = await import('./Documentos.stories')
const { DocumentosDoCliente } = await import('./Documentos')

type Props = ComponentProps<typeof DocumentosDoCliente>
const base = Padrao.args as Props

/** Hub sem admin, decisão 11: o Dono vê a aba Documentos do cliente (D05), não opera. */
describe('hub · aba Documentos do cliente, na visão do Dono', () => {
	const doDono = (): string =>
		renderToStaticMarkup(
			<DocumentosDoCliente
				{...base}
				embutido
				somenteLeitura
				telefone="83999994821"
				renda={{ rotulo: 'Formal · R$ 4.200,00' }}
				documentos={base.documentos.map(d => ({
					...d,
					acao: d.situacao === 'APROVADO' ? 'Abrir' : undefined,
				}))}
			/>,
		)

	it('mostra a lista e deixa abrir o documento', () => {
		const html = doDono()
		expect(html).toContain('RG e CPF')
		expect(html).toContain('>Abrir<')
		expect(html).toContain('Formal · R$ 4.200,00')
	})

	it('sem nenhum botão que escreve: anexar, pedir acesso, declarar ou trocar a renda', () => {
		const html = doDono()
		for (const texto of ['Anexar', 'Pedir acesso', 'Declarar renda', '>Trocar<'])
			expect({ texto, aparece: html.includes(texto) }).toEqual({ texto, aparece: false })
	})

	it('sem o WhatsApp nem a regra de prazo do corretor', () => {
		const html = doDono()
		expect(html).not.toContain('wa.me')
		expect(html).not.toContain('sem telefone cadastrado')
		expect(html).not.toContain('Você vê estes documentos')
	})
})
