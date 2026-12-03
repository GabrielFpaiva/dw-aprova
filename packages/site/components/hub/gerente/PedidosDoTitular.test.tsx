import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/pedidos-do-titular' })
const { Padrao } = await import('./PedidosDoTitular.stories')
const { PedidosDoTitular } = await import('./PedidosDoTitular')
const { TIPO_DO_PEDIDO } = await import('./rotulosDoPedido')

type Props = ComponentProps<typeof PedidosDoTitular>

/**
 * 125-A, C-1 e D-5: o estado ativo é prop explícita do `Seletor` que fica fora da barra, ligada só quando o valor não é
 * o "todos". O inventário da 125-A deixou a A15 de fora.
 */
describe('hub · A15 pedidos do titular', () => {
	const ativos = (html: string) => html.match(/data-ativo=""/g)?.length ?? 0

	it('o filtro de tipo fica ativo com um tipo escolhido', () => {
		const args = Padrao.args as Props
		expect(ativos(renderToStaticMarkup(<PedidosDoTitular {...args} />))).toBe(0)
		const comTipo = renderToStaticMarkup(<PedidosDoTitular {...args} filtroDeTipo={TIPO_DO_PEDIDO.COPIA} />)
		expect(ativos(comTipo)).toBe(1)
		expect(comTipo).toContain(`aria-label="${TIPO_DO_PEDIDO.COPIA}, filtro ligado"`)
	})
})
