import { describe, expect, it, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/pre-aprovacoes', useRouter: () => ({}) }))
const { Padrao, DoGerente, Vazia } = await import('./FilaDePreAprovacoes.stories')
const { FilaDePreAprovacoes } = await import('./FilaDePreAprovacoes')
const { CartaoDePreAprovacoes } = await import('../CartaoDePreAprovacoes')

type Props = Parameters<typeof FilaDePreAprovacoes>[0]
const html = (args: unknown) => renderToStaticMarkup(<FilaDePreAprovacoes {...(args as Props)} />)

describe('hub · a fila das pré-aprovações (UDoEj)', () => {
	it('cada cliente é uma linha que leva à ficha, com "enviada em" e os documentos aguardando', () => {
		const h = html(Padrao.args)
		expect(h).toContain('3 clientes do app esperando a sua revisão')
		expect(h).toContain('href="/dwhub/clientes/c1"')
		expect(h).toContain('enviada em 18/10')
		expect(h).toContain('>3 aguardando<')
		expect(h).toContain('Documentos aguardando')
	})

	it('o Gerente vê o cliente sem corretor com "Atribuir corretor" (J1), sem o "sua revisão"', () => {
		const h = html(DoGerente.args)
		expect(h).toContain('2 clientes do app em pré-aprovação')
		expect(h).toContain('>Atribuir corretor<')
	})

	it('vazia, diz que não há o que revisar', () => {
		expect(html(Vazia.args)).toContain('Nenhuma pré-aprovação para revisar.')
	})
})

describe('hub · o cartão das pré-aprovações na Visão geral (TFrcJ, P18)', () => {
	it('mostra o número e leva à fila', () => {
		const h = renderToStaticMarkup(<CartaoDePreAprovacoes quantidade={3} />)
		expect(h).toContain('Pré-aprovações para revisar (3)')
		expect(h).toContain('href="/dwhub/pre-aprovacoes"')
		expect(h).toContain('Ver a fila')
	})

	it('com zero, some', () => {
		expect(renderToStaticMarkup(<CartaoDePreAprovacoes quantidade={0} />)).toBe('')
	})
})
