import { afterEach, describe, expect, it, spyOn } from 'bun:test'
import { isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as api from '@/lib/hub/api'
import type { DialogoDeTriagemProps } from './DialogoDeTriagem'
import { useDialogoDeTriagem } from './useDialogoDeTriagem'

/**
 * O `aoConfirmar` do diálogo aberto. Sem DOM aqui: o harness abre o diálogo na própria renderização
 * (a atualização na fase de render refaz o componente com ele aberto) e devolve o que a tela clicaria.
 */
function confirmarDoDialogoAberto(): () => void {
	let abriu = false
	let dialogo = null as ReactNode
	function Harness() {
		const triagem = useDialogoDeTriagem(async () => {})
		if (!abriu) {
			abriu = true
			triagem.abrir('lead-1', 'Ana Souza')
		}
		dialogo = triagem.dialogo
		return null
	}
	renderToStaticMarkup(<Harness />)
	if (!isValidElement<DialogoDeTriagemProps>(dialogo)) throw new Error('o diálogo não abriu')
	const confirmar = dialogo.props.aoConfirmar
	if (!confirmar) throw new Error('sem aoConfirmar')
	return confirmar
}

describe('hub · useDialogoDeTriagem (review da #187)', () => {
	let chamada: ReturnType<typeof spyOn> | undefined
	afterEach(() => chamada?.mockRestore())

	/** Dois cliques no mesmo tick passariam pelo estado antes de ele mudar: a trava é uma ref. */
	it('dois cliques no mesmo tick gravam uma vez só', async () => {
		let soltar = () => {}
		chamada = spyOn(api, 'chamarApi').mockImplementation(
			() =>
				new Promise<never>(resolve => {
					soltar = () => resolve(undefined as never)
				}),
		)
		const confirmar = confirmarDoDialogoAberto()

		confirmar()
		confirmar()
		soltar()
		await new Promise(resolve => setTimeout(resolve, 0))

		expect(chamada).toHaveBeenCalledTimes(1)
	})
})
