import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes', useRouter: () => ({}) }))
const { Carteira, CarteiraComCredito } = await import('./Clientes.stories')
const { ComCreditoNaoAprovado, Padrao: DoCorretor } = await import('../corretor/Clientes.stories')
const { Clientes } = await import('./Clientes')
const { ClientesDoCorretor } = await import('../corretor/Clientes')

type Props = ComponentProps<typeof Clientes>
type PropsDoCorretor = ComponentProps<typeof ClientesDoCorretor>

/** Task 72: a etiqueta do crédito (task 65) e o filtro da fila de quem espera a análise. */
describe('hub · crédito na carteira (A03 e B04)', () => {
	it('sem crédito e sem o filtro, a A03 fica como no pen', () => {
		const html = renderToStaticMarkup(<Clientes {...(Carteira.args as Props)} />)
		expect(html).not.toContain('data-slot="filtro-do-credito"')
		expect(html).not.toContain('Aguardando análise')
		expect(html).not.toContain('Crédito não aprovado')
	})

	it('a linha com crédito troca o selo, e o filtro fica junto do corretor', () => {
		const html = renderToStaticMarkup(<Clientes {...(CarteiraComCredito.args as Props)} />)
		expect(html).toContain('data-slot="filtro-do-credito"')
		expect(html).toContain('Todo crédito')
		expect(html).toContain('data-tom="warn">Aguardando análise')
		expect(html).toContain('data-tom="danger">Crédito não aprovado')
	})

	it('o filtro escolhido diz o recorte e esvazia com a frase dele', () => {
		const html = renderToStaticMarkup(
			<Clientes
				{...(CarteiraComCredito.args as Props)}
				filtroDeCredito={{ escolhido: 'AGUARDANDO_ANALISE' }}
				clientes={[]}
			/>,
		)
		expect(html).toContain('Aguardando análise de crédito')
		expect(html).toContain('Nenhum cliente esperando a análise de crédito.')
	})

	it('na B04, o crédito troca o selo e o link da negociação diz o selo novo', () => {
		const semCredito = renderToStaticMarkup(<ClientesDoCorretor {...(DoCorretor.args as PropsDoCorretor)} />)
		expect(semCredito).not.toContain('Crédito não aprovado')
		const html = renderToStaticMarkup(
			<ClientesDoCorretor {...(ComCreditoNaoAprovado.args as PropsDoCorretor)} />,
		)
		expect(html).toContain('data-tom="danger">Crédito não aprovado')
	})
})
