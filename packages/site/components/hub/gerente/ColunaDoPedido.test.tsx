import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CopiaDosDados } from './ColunaDoPedido'

const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('hub · A16.9 o painel da cópia dos dados', () => {
	const painel = (conversasSoltas?: number) =>
		texto(
			renderToStaticMarkup(
				<CopiaDosDados copia={{ tipo: 'nao-gerada' }} semEmail={false} conversasSoltas={conversasSoltas} />,
			),
		)

	it('diz que entram as conversas com a Duda e o follow-up mensal, que o PDF traz', () => {
		expect(painel()).toContain('conversas com a Duda')
		expect(painel()).toContain('follow-up mensal')
	})

	it('avisa da conversa do mesmo WhatsApp que ninguém ligou ao titular, que fica fora da cópia', () => {
		expect(painel(1)).toContain(
			'1 conversa com o mesmo WhatsApp não está ligada a este titular e não entra na cópia. Confira se é dele antes de responder.',
		)
		expect(painel(3)).toContain(
			'3 conversas com o mesmo WhatsApp não estão ligadas a este titular e não entram na cópia.',
		)
		for (const sem of [0, undefined]) expect(painel(sem)).not.toContain('mesmo WhatsApp')
	})
})
