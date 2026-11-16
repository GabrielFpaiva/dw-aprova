import { describe, expect, it } from 'bun:test'
import { CircleArrowRight, Plus, UserPlus } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BotaoFlutuante } from './BotaoFlutuante'

/**
 * Task 124: a ação da tela ("Novo lead", "Convidar usuário"…) é um botão flutuante no canto de baixo, no celular e no
 * desktop. No desktop, ícone e texto; no celular, só um ícone (o CSS escolhe), com o rótulo como nome acessível. O "+"
 * do celular é só de quem cria: a ação que não cria mostra o próprio ícone.
 */
describe('hub · o botão flutuante da ação da tela', () => {
	it('leva o rótulo como nome, o ícone da ação, o ícone do celular e o texto', () => {
		const html = renderToStaticMarkup(
			<BotaoFlutuante
				acao={{ rotulo: 'Novo lead', icone: UserPlus, iconeNoCelular: Plus, aoClicar: () => {} }}
			/>,
		)
		expect(html).toMatch(/^<button type="button" class="dwhub-botao dwhub-botao-flutuante"/)
		expect(html).toContain('aria-label="Novo lead"')
		expect(html).toContain('data-variante="primario"')
		expect(html).toMatch(/<svg[^>]*lucide-user-plus dwhub-botao-flutuante-icone"/)
		expect(html).toMatch(/<svg[^>]*lucide-plus dwhub-botao-flutuante-no-celular"/)
		expect(html).toContain('<span class="dwhub-botao-flutuante-texto">Novo lead</span>')
		expect(html).not.toContain('disabled')
	})

	it('a ação que não cria leva o próprio ícone ao celular, nunca o "+"', () => {
		const html = renderToStaticMarkup(
			<BotaoFlutuante acao={{ rotulo: 'Atualizar etapa', icone: CircleArrowRight, aoClicar: () => {} }} />,
		)
		expect(html).toContain('aria-label="Atualizar etapa"')
		expect(html).toMatch(/<svg[^>]*lucide-circle-arrow-right[^"]* dwhub-botao-flutuante-no-celular"/)
		expect(html).not.toContain('lucide-plus')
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
