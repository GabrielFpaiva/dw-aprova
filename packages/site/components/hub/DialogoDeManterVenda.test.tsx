import { describe, expect, it, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const { ManterVenda } = await import('./DialogosDaNegociacao')

/** Task 35 (D06.2): o diálogo do "Manter venda", na casca dos diálogos da negociação. */
describe('hub · diálogo "Manter a venda"', () => {
	const html = (motivo: string) =>
		renderToStaticMarkup(
			<ManterVenda subtitulo="Carlos Henrique Lima · Vista Norte · T1 · 302" motivo={motivo} />,
		)
	const botao = (texto: string) =>
		texto.match(/<button[^>]*>(?:(?!<\/button>).)*Manter venda<\/button>/)?.[0] ?? ''

	it('o título, o campo do combinado e a nota do que acontece', () => {
		const texto = html('')
		expect(texto).toContain('Manter a venda')
		expect(texto).toContain('Carlos Henrique Lima · Vista Norte · T1 · 302')
		expect(texto).toContain('O que foi combinado')
		expect(texto).not.toContain('Motivo (fica na auditoria)')
		expect(texto).toContain(
			'O aviso sai da sua visão geral e o corretor é avisado de que a venda segue. Se ele avisar de novo, o aviso volta.',
		)
	})
	it('sem o combinado, o "Manter venda" fica desligado', () => {
		expect(botao(html(''))).toContain('disabled')
		expect(botao(html('renegociamos a entrada'))).not.toContain('disabled')
	})
})
