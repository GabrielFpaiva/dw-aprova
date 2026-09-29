import { describe, expect, it } from 'bun:test'
import { Lock } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeMotivo } from './DialogoDeMotivo'

const dialogo = (motivo: string) =>
	renderToStaticMarkup(
		<DialogoDeMotivo
			icone={Lock}
			tom="danger"
			titulo="Bloquear T1 · 205"
			subtitulo="Reserva do Vale"
			acao={{ rotulo: 'Bloquear unidade', icone: Lock }}
			motivo={motivo}
		/>,
	)

/** O botão que confirma, pelo rótulo: o `<button …>` que o contém. */
const botao = (html: string, rotulo: string) => {
	const fim = html.indexOf(rotulo)
	return html.slice(html.lastIndexOf('<button', fim), fim)
}

describe('hub · diálogo de motivo (anexo B, itens 39 e A06)', () => {
	it('em branco, ou só com espaços, não confirma e diz por quê', () => {
		for (const motivo of ['', '   ']) {
			const b = botao(dialogo(motivo), 'Bloquear unidade')
			expect(b).toContain('disabled')
			expect(b).toContain('Escreva o motivo para continuar')
		}
	})

	it('com o motivo escrito, confirma', () => {
		expect(botao(dialogo('Laudo pendente'), 'Bloquear unidade')).not.toContain('disabled')
	})

	it('o rótulo avisa que o motivo é obrigatório', () => {
		expect(dialogo('')).toContain('Motivo (obrigatório, fica na auditoria)')
	})
})
