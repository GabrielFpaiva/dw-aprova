import { describe, expect, it, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({
	usePathname: () => '/dwhub/negociacoes/nova',
	useRouter: () => ({}),
}))
const { NovaNegociacao } = await import('./NovaNegociacao')

const opcao = (comUnidade: boolean) => ({
	interesseId: 'i1',
	unidade: comUnidade ? 'Reserva do Vale · T2 · 411' : 'Reserva do Vale · Térreo',
	detalhe: 'R$ 281.000',
	disponivel: true,
	motivo: null,
	comUnidade,
})

const html = (comUnidade: boolean) =>
	renderToStaticMarkup(
		<NovaNegociacao iniciais="CR" cliente="Ana Souza" opcoes={[opcao(comUnidade)]} escolhido="i1" />,
	)

/**
 * Review da #225 (P2 do Codex): o interesse de antes da task 93 ainda tem unidade, e iniciar por ele tira a
 * unidade do estoque e encerra os interesses de outros clientes nela. O aviso dizia "Nada sai do estoque"
 * para os dois.
 */
describe('hub · B07 com e sem unidade (task 93)', () => {
	it('sem unidade, nada sai do estoque', () => {
		expect(html(false)).toContain('Nada sai do estoque')
	})

	it('com a unidade de antes, o aviso diz que ela sai do estoque', () => {
		const h = html(true)
		expect(h).not.toContain('Nada sai do estoque')
		expect(h).toContain('a unidade sai do estoque')
	})
})
