import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes', useRouter: () => ({}) }))
const { Carteira, CarteiraComCredito, ContratoEEntrega } = await import('./Clientes.stories')
const { ComCreditoNaoAprovado, Padrao: DoCorretor } = await import('../corretor/Clientes.stories')
const { Clientes } = await import('./Clientes')
const { ClientesDoCorretor } = await import('../corretor/Clientes')

type Props = ComponentProps<typeof Clientes>
type PropsDoCorretor = ComponentProps<typeof ClientesDoCorretor>

/** Task 41: o entregue tem o próprio selo na A03, e a etapa que o site não conhece não derruba a tela. */
describe('hub · imóvel entregue na carteira (A03 e B04)', () => {
	it('na aba de contrato, o assinado e o entregue com o selo de cada um', () => {
		const html = renderToStaticMarkup(<Clientes {...(ContratoEEntrega.args as Props)} />)
		expect(html).toContain('data-tom="green">Contrato assinado')
		expect(html).toContain('data-tom="green">Imóvel entregue')
	})

	it('na B04, o entregue tem o mesmo selo', () => {
		const args = DoCorretor.args as PropsDoCorretor
		const comEntregue = {
			...args,
			clientes: args.clientes.map(c => ({ ...c, etapa: 'IMOVEL_ENTREGUE' as const })),
		}
		expect(renderToStaticMarkup(<ClientesDoCorretor {...comEntregue} />)).toContain('Imóvel entregue')
	})

	it('a etapa que a API trouxe e o site não conhece vira um selo neutro, nas duas', () => {
		const a03 = Carteira.args as Props
		const b04 = DoCorretor.args as PropsDoCorretor
		const desconhecida = 'ETAPA_NOVA' as never
		expect(
			renderToStaticMarkup(
				<Clientes {...a03} clientes={a03.clientes.map(c => ({ ...c, etapa: desconhecida }))} />,
			),
		).toContain('data-tom="neutro">Etapa nova')
		expect(
			renderToStaticMarkup(
				<ClientesDoCorretor {...b04} clientes={b04.clientes.map(c => ({ ...c, etapa: desconhecida }))} />,
			),
		).toContain('Etapa nova')
	})
})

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

/** Task 92 (reunião de 08/10): o WhatsApp do cliente à vista na A03, para o contato rápido. */
describe('hub · A03 WhatsApp do cliente', () => {
	const base = Carteira.args as Props

	it('com a API que manda o número, a coluna CONTATO leva ao WhatsApp, e o sem número fica com o travessão', () => {
		const [primeiro, segundo, ...resto] = base.clientes
		const html = renderToStaticMarkup(
			<Clientes
				{...base}
				clientes={[
					{ ...(primeiro as (typeof base.clientes)[number]), whatsapp: '83999124477' },
					{ ...(segundo as (typeof base.clientes)[number]), whatsapp: null },
					...resto,
				]}
			/>,
		)

		expect(html).toContain('CONTATO')
		expect(html).toContain('href="https://wa.me/5583999124477"')
	})

	it('com a API de antes (sem o campo), a A03 fica como no pen', () => {
		const html = renderToStaticMarkup(<Clientes {...base} />)

		expect(html).not.toContain('CONTATO')
		expect(html).not.toContain('wa.me')
	})
})

/** Task 42, primeira PR: a lista que passou de 50 diz que parou, abaixo da tabela. */
describe('hub · A03 e B04 com a lista cortada', () => {
	const CORTE = 'Mostrando 50 de 132. Refine pela aba.'
	it('a A03 mostra o aviso que recebe, e sem ele nada', () => {
		const args = Carteira.args as Props
		expect(renderToStaticMarkup(<Clientes {...args} corte={CORTE} />)).toContain(
			`<p class="dwhub-corte">${CORTE}</p>`,
		)
		expect(renderToStaticMarkup(<Clientes {...args} />)).not.toContain('dwhub-corte')
	})
	it('a B04 também', () => {
		const args = DoCorretor.args as PropsDoCorretor
		expect(renderToStaticMarkup(<ClientesDoCorretor {...args} corte={CORTE} />)).toContain(
			`<p class="dwhub-corte">${CORTE}</p>`,
		)
		expect(renderToStaticMarkup(<ClientesDoCorretor {...args} />)).not.toContain('dwhub-corte')
	})
})
