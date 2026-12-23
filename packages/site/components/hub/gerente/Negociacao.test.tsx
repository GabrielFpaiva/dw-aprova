import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/negociacoes/n1' })
const { ContratoAssinado: Padrao } = await import('./Negociacao.stories')
const { Negociacao } = await import('./Negociacao')

type Props = ComponentProps<typeof Negociacao>
const tela = (situacao: Props['negociacao']['situacao']) => {
	const base = Padrao.args as Props
	return renderToStaticMarkup(<Negociacao {...base} negociacao={{ ...base.negociacao, situacao }} />)
}

/** Anexo B, P2 do N6: depois de cancelar, a A06 ainda dizia "Unidade bloqueada" — ela voltou ao estoque. */
describe('hub · A06 o painel da unidade conta onde ela está', () => {
	it('em andamento, a unidade está presa à negociação', () => {
		expect(tela('CONTRATO_ASSINADO')).toContain('Unidade bloqueada')
	})

	it('cancelada, voltou ao estoque', () => {
		const html = tela('CANCELADA')
		expect(html).not.toContain('Unidade bloqueada')
		expect(html).toContain('Unidade devolvida ao estoque')
	})

	it('entregue, foi vendida', () => {
		const html = tela('ENTREGUE')
		expect(html).not.toContain('Unidade bloqueada')
		expect(html).toContain('Unidade vendida')
	})

	/** Task 93 (reunião de 08/10): sem unidade, nada fica bloqueado, devolvido nem vendido do estoque. */
	it('sem unidade, o painel é o do imóvel da negociação', () => {
		const base = Padrao.args as Props
		const html = renderToStaticMarkup(
			<Negociacao {...base} unidade={{ ...base.unidade, semUnidade: true }} />,
		)
		expect(html).toContain('Imóvel da negociação')
		expect(html).not.toContain('Unidade bloqueada')
	})
})

/** Task 70: a venda congelada no contrato, que só o Gerente lê na A06. */
describe('hub · A06 o painel da venda', () => {
	it('aparece com a venda, e não sem ela', async () => {
		const { ComVenda } = await import('./Negociacao.stories')
		const comVenda = renderToStaticMarkup(<Negociacao {...(ComVenda.args as Props)} />)
		expect(comVenda).toContain('Venda')
		expect(comVenda).toContain('R$ 14.450 · 5% do VGV')
		expect(tela('CONTRATO_ASSINADO')).not.toContain('Gravada na assinatura do contrato')
	})

	it('formata o VGV, a data e a comissão como a API gravou, e diz quando não houve percentual', async () => {
		const { dadosDaVenda } = await import('./conectadas/NegociacaoConectada')
		const venda = {
			vgv: '175000.00',
			contratoAssinadoEm: new Date('2026-09-22T15:00:00.000Z'),
			comissaoPercentual: '5.50',
			comissao: '9625.00',
		}
		expect(dadosDaVenda(venda)).toEqual([
			{ rotulo: 'VGV', valor: 'R$ 175.000' },
			{ rotulo: 'Contrato assinado em', valor: '22/09/2026' },
			{ rotulo: 'Comissão', valor: 'R$ 9.625 · 5,5% do VGV' },
		])
		expect(dadosDaVenda({ ...venda, comissaoPercentual: null, comissao: null })[2]).toEqual({
			rotulo: 'Comissão',
			valor: 'Sem percentual definido na assinatura',
		})
	})
})

/** Task 69: o financeiro na lateral da A06, com a próxima etapa quando a API a oferece. */
describe('hub · A06 painel do financeiro', () => {
	const lido = {
		id: 'f1',
		negociacaoId: 'n1',
		etapa: 'NOTA_EMITIDA',
		prefeituraPagouEm: '2026-09-20',
		nota: { numero: 'NFS-e 457', emitidaEm: '2026-09-22', valor: '4500.00' },
		pagamento: null,
		abertoEm: new Date('2026-09-18T15:00:00Z'),
		atualizadoEm: new Date('2026-09-22T15:00:00Z'),
		encerradoEm: null,
	}
	const base = Padrao.args as Props

	it('mostra a nota, e o registro do pagamento só com a ação', () => {
		const semAcao = renderToStaticMarkup(<Negociacao {...base} financeiro={{ lido }} />)
		expect(semAcao).toContain('NFS-e 457 · 22/09/2026 · R$ 4.500')
		expect(semAcao).not.toContain('Registrar pagamento')

		const comAcao = renderToStaticMarkup(
			<Negociacao
				{...base}
				financeiro={{ lido, acao: { rotulo: 'Registrar pagamento', aoClicar: () => {} } }}
			/>,
		)
		expect(comAcao).toContain('Registrar pagamento')
	})
})

/** Task 35: com aviso de desistência pendente, a A06 mostra o aviso e o "Manter venda" ao lado do "Cancelar". */
describe('hub · A06 manter a venda', () => {
	const base = Padrao.args as Props
	const AVISO =
		'Marina Souza avisou em 22/09 que o cliente quer desistir: as parcelas não cabem mais no orçamento.'
	it('com aviso pendente: o aviso acima da linha do tempo e o botão antes do "Cancelar negociação"', () => {
		const html = renderToStaticMarkup(<Negociacao {...base} avisoDeDesistencia={AVISO} podeManter />)
		expect(html).toContain(AVISO)
		expect(html.indexOf('Manter venda')).toBeGreaterThan(-1)
		expect(html.indexOf('Manter venda')).toBeLessThan(html.indexOf('Cancelar negociação'))
		expect(html.indexOf(AVISO)).toBeLessThan(html.indexOf('Etapa comercial'))
	})
	it('sem aviso, nem o aviso nem o botão', () => {
		const html = renderToStaticMarkup(<Negociacao {...base} avisoDeDesistencia={null} podeManter={false} />)
		expect(html).not.toContain('Manter venda')
		expect(html).not.toContain('quer desistir:')
	})
})

/**
 * Segunda revisão da #441: a A06 era só leitura, sem o "Corrigido". Com a correção aberta no processo, o contrato sai do
 * "Avançar para…" (a API o recusaria), a tela diz por quê e oferece o "Corrigido" no lugar do corretor.
 */
describe('hub · A06 com a correção aberta no processo', () => {
	it('diz por que o contrato não está no "Avançar para…" e oferece o "Corrigido"', () => {
		const base = Padrao.args as Props
		const html = renderToStaticMarkup(
			<Negociacao
				{...base}
				correcaoAberta={{ texto: 'Há correção aberta com o corretor.', aoMarcarCorrigido: () => {} }}
			/>,
		)
		expect(html).toContain('Há correção aberta com o corretor.')
		expect(html).toContain('>Corrigido<')
		const sem = renderToStaticMarkup(<Negociacao {...base} />)
		expect(sem).not.toContain('>Corrigido<')
	})
})
