import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/perfil' })
const { Alertas, PreferenciasDeAlertas } = await import('./Alertas')

const PROPS = {
	linhas: [
		{ tipo: 'DOCUMENTO_PARA_REVISAR', titulo: 'Documento para revisar', detalhe: 'Um arquivo', ligado: true },
	],
	frequencia: 'NA_HORA' as const,
}

/** Os painéis, pelo nome acessível, na ordem do HTML. */
function paineis(html: string): string[] {
	return [...html.matchAll(/<section[^>]*aria-label="(Frequência|Quando avisar por e-mail)"/g)].map(
		m => m[1] as string,
	)
}

describe('hub · Alertas por e-mail, a ordem dos painéis', () => {
	it('no Meu perfil a frequência vem acima da lista: na lateral, deixava a coluna vazia ao lado dela', () => {
		expect(paineis(renderToStaticMarkup(<PreferenciasDeAlertas {...PROPS} />))).toEqual([
			'Frequência',
			'Quando avisar por e-mail',
		])
	})

	it('a G04 continua como o pen: a lista e, na lateral, a frequência', () => {
		expect(paineis(renderToStaticMarkup(<Alertas iniciais="RC" {...PROPS} />))).toEqual([
			'Quando avisar por e-mail',
			'Frequência',
		])
	})
})

/** Task 124: no Meu perfil cada mudança grava na hora; o botão "Salvar alertas" saiu. */
describe('hub · Preferências, sem o botão de salvar', () => {
	it('não tem o "Salvar alertas" e avisa enquanto grava', () => {
		const parada = renderToStaticMarkup(<PreferenciasDeAlertas {...PROPS} />)
		const gravando = renderToStaticMarkup(<PreferenciasDeAlertas {...PROPS} salvando />)

		expect(parada).not.toContain('Salvar alertas')
		expect(parada).toMatch(/role="status"[^>]*><\/p>/)
		expect(gravando).toMatch(/role="status"[^>]*>Salvando…<\/p>/)
	})

	/** O `disabled` nativo tira o interruptor do foco de quem acabou de apertá-lo no teclado (como o "Sair"). */
	it('gravando, os interruptores ficam aria-disabled, não disabled', () => {
		const html = renderToStaticMarkup(<PreferenciasDeAlertas {...PROPS} salvando />)

		expect(html).toMatch(/<input[^>]*role="switch"[^>]*aria-disabled="true"/)
		expect(html).not.toMatch(/<input[^>]*role="switch"[^>]*disabled=""/)
	})
})

/** Review da PR: o erro no pé da lista ficava a ~1000 px da frequência, e o interruptor voltava sem explicação. */
describe('hub · Preferências, o erro da gravação', () => {
	it('aparece flutuando, não no pé da lista', () => {
		const html = renderToStaticMarkup(
			<PreferenciasDeAlertas {...PROPS} erro="Não foi possível salvar. Tente de novo." />,
		)

		expect(html).toMatch(/class="dwhub-erro dwhub-erro-flutuante" role="alert">Não foi possível salvar/)
		expect(html.match(/role="alert"/g)).toHaveLength(1)
	})
})
