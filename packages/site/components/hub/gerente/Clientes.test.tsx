import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/clientes' })
const { Carteira, CarteiraComCredito, ContratoEEntrega } = await import('./Clientes.stories')
const { ComCreditoNaoAprovado, Padrao: DoCorretor } = await import('../corretor/Clientes.stories')
const { Clientes } = await import('./Clientes')
const { ClientesDoCorretor } = await import('../corretor/Clientes')
const { BarraDeFiltros } = await import('../BarraDeFiltros')
const { propsDoTipo } = await import('@/lib/testes/semDom')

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
	/** As chaves das dimensões que a A03 deu à barra (125-A): o crédito só com a API que o aplica. */
	const dimensoesDaBarra = (props: Props) =>
		propsDoTipo(Clientes(props), BarraDeFiltros)?.dimensoes.map(d => d.chave)

	it('sem crédito e sem o filtro, a A03 fica como no pen', () => {
		const html = renderToStaticMarkup(<Clientes {...(Carteira.args as Props)} />)
		expect(dimensoesDaBarra(Carteira.args as Props)).toEqual(['corretor'])
		expect(html).not.toContain('Aguardando análise')
		expect(html).not.toContain('Crédito não aprovado')
	})

	it('a linha com crédito troca o selo, e o filtro do crédito é a dimensão que vem depois do corretor na barra', () => {
		const html = renderToStaticMarkup(<Clientes {...(CarteiraComCredito.args as Props)} />)
		expect(dimensoesDaBarra(CarteiraComCredito.args as Props)).toEqual(['corretor', 'credito'])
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

/** Task 42: a paginação abaixo da tabela, com o texto e os dois botões (C · Paginação). */
describe('hub · A03 e B04 com mais de uma página', () => {
	const paginacao = { pagina: { atual: 2, porPagina: 50, total: 342 } }
	it('a A03 mostra a paginação que recebe, e sem ela nada', () => {
		const args = Carteira.args as Props
		const html = renderToStaticMarkup(<Clientes {...args} paginacao={paginacao} />)
		expect(html).toContain('<p>Mostrando 51–100 de 342</p>')
		expect(html).toContain('>Próxima</button>')
		expect(renderToStaticMarkup(<Clientes {...args} />)).not.toContain('dwhub-paginacao')
	})
	it('a B04 também', () => {
		const args = DoCorretor.args as PropsDoCorretor
		expect(renderToStaticMarkup(<ClientesDoCorretor {...args} paginacao={paginacao} />)).toContain(
			'<p>Mostrando 51–100 de 342</p>',
		)
		expect(renderToStaticMarkup(<ClientesDoCorretor {...args} />)).not.toContain('dwhub-paginacao')
	})
})
