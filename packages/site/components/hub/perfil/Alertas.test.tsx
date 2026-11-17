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
