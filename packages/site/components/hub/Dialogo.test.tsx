import { describe, expect, it } from 'bun:test'
import { Check, Info } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Dialogo } from './Dialogo'

function dialogo(titulo: string) {
	return (
		<Dialogo
			topo={126}
			icone={Info}
			tom="navy"
			titulo={titulo}
			subtitulo="O que acontece depois"
			primario={{ rotulo: 'Salvar', icone: Check }}
		>
			<p>corpo</p>
		</Dialogo>
	)
}

/** O texto que um atributo do diálogo aponta, pelo `id`. */
function apontado(html: string, atributo: string) {
	const id = html.match(new RegExp(`role="dialog"[^>]*${atributo}="([^"]+)"`))?.[1]
	return { id, texto: id ? html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))?.[1] : undefined }
}

/** Anexo B da supertask de 29/09, P2 da frente N2: diálogo sem `aria-describedby` e com `id` fixo. */
describe('hub · Dialogo', () => {
	it('é nomeado pelo título e descrito pelo subtítulo', () => {
		const html = renderToStaticMarkup(dialogo('Cancelar negociação'))
		expect(apontado(html, 'aria-labelledby').texto).toBe('Cancelar negociação')
		expect(apontado(html, 'aria-describedby').texto).toBe('O que acontece depois')
	})

	it('dois diálogos na mesma página não repetem o id do título', () => {
		const html = renderToStaticMarkup(
			<>
				{dialogo('Um')}
				{dialogo('Outro')}
			</>,
		)
		const ids = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map(m => m[1])
		expect(ids).toHaveLength(2)
		expect(new Set(ids).size).toBe(2)
	})
})
