import { describe, expect, it } from 'bun:test'
import { UserPlus } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BotaoFlutuante } from './BotaoFlutuante'

/**
 * Task 124: a ação da tela ("Novo lead", "Convidar usuário"…) é um botão flutuante no canto de baixo, no celular e no
 * desktop. No desktop, ícone e texto; no celular, só o "+" (o CSS escolhe), com o rótulo como nome acessível.
 */
describe('hub · o botão flutuante da ação da tela', () => {
	it('leva o rótulo como nome, o ícone da ação, o "+" e o texto', () => {
		const html = renderToStaticMarkup(
			<BotaoFlutuante acao={{ rotulo: 'Novo lead', icone: UserPlus, aoClicar: () => {} }} />,
		)
		expect(html).toMatch(/^<button type="button" class="dwhub-botao dwhub-botao-flutuante"/)
		expect(html).toContain('aria-label="Novo lead"')
		expect(html).toContain('data-variante="primario"')
		expect(html).toContain('lucide-user-plus')
		expect(html).toContain('lucide-plus')
		expect(html).toContain('<span class="dwhub-botao-flutuante-texto">Novo lead</span>')
		expect(html).not.toContain('disabled')
	})

	it('desligado de propósito, diz por quê', () => {
		const html = renderToStaticMarkup(
			<BotaoFlutuante
				acao={{
					rotulo: 'Novo empreendimento',
					icone: UserPlus,
					desabilitado: true,
					dica: 'Só o Gerente cadastra.',
				}}
			/>,
		)
		expect(html).toContain('disabled=""')
		expect(html).toContain('title="Só o Gerente cadastra."')
	})
})
