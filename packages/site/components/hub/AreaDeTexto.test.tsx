import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { AreaDeTexto } from './AreaDeTexto'

describe('hub · AreaDeTexto', () => {
	/** Revisar-pr da origem do lead (task 18): o erro da observação tem de chegar ao leitor de tela. */
	it('com erro, a caixa fica inválida e o texto do erro a descreve, como no Campo', () => {
		const html = renderToStaticMarkup(
			<AreaDeTexto rotulo="Observação" altura={72} erro="Use até 500 caracteres na observação." />,
		)
		expect(html).toContain('aria-invalid="true"')
		expect(html).toContain('data-erro')
		const descrito = html.match(/aria-describedby="([^"]+)"/)?.[1]
		expect(descrito).toBeTruthy()
		expect(html).toContain(`id="${descrito}"`)
		expect(html).toContain('Use até 500 caracteres na observação.')
	})

	it('sem erro, nada de inválido', () => {
		const html = renderToStaticMarkup(<AreaDeTexto rotulo="Observação" altura={72} ajuda="Opcional." />)
		expect(html).not.toContain('aria-invalid')
		expect(html).not.toContain('data-erro')
	})
})
