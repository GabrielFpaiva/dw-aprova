import { describe, expect, it, mock } from 'bun:test'
import { Paperclip } from 'lucide-react'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { Padrao } = await import('./Cliente.stories')
const { Cliente } = await import('./Cliente')

const vezes = (html: string, texto: string) => html.split(texto).length - 1

describe('hub · B16 cliente do corretor', () => {
	/** Teste de 28/09: navbar, cabeçalho e card mostravam o mesmo "Anexar documentos". */
	it('a ação do próximo passo aparece uma vez só, no card', () => {
		const props = {
			...(Padrao.args as ComponentProps<typeof Cliente>),
			doCorretor: true,
			proximoPasso: {
				titulo: 'Anexar documentos',
				detalhe: 'Faltam: RG e CPF.',
				botao: { rotulo: 'Anexar documentos', icone: Paperclip, aoClicar: () => {} },
			},
		}
		const html = renderToStaticMarkup(<Cliente {...props} />)
		// uma no subtítulo do card, uma no botão dele
		expect(vezes(html, 'Anexar documentos')).toBe(2)
		expect(html).not.toContain('Abrir negociação')
	})
})
