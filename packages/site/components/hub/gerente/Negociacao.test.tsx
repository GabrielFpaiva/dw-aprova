import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/negociacoes/n1', useRouter: () => ({}) }))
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
