import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { AbaHistorico, AbaInteresses, AbaVisitas } from './AbasDeLeitura'

const evento = (id: string) => ({
	id,
	dia: '20/08',
	hora: '14:32',
	tipo: 'NEGOCIACAO_INICIADA' as const,
	titulo: 'Negociação iniciada',
	alvo: 'Reserva do Vale',
	autor: { nome: 'Marina Souza', perfil: 'Corretor' },
})

describe('hub · abas de leitura do cliente e da negociação', () => {
	it('o histórico não leva ao detalhe do evento, que ainda não existe, e diz quando corta a lista', () => {
		const html = renderToStaticMarkup(
			<AbaHistorico subtitulo="Tudo o que foi feito" total={150} eventos={[evento('1'), evento('2')]} />,
		)
		expect(html).not.toContain('Ver detalhe')
		expect(html).toContain('20/08')
		expect(html).toContain('mostrando os 2 mais recentes de 150')
	})

	it('lista vazia diz que não há nada, em vez de uma tabela sem linhas', () => {
		expect(renderToStaticMarkup(<AbaInteresses interesses={[]} />)).toContain(
			'ainda não manifestou interesse',
		)
		expect(renderToStaticMarkup(<AbaVisitas subtitulo="" visitas={[]} />)).toContain('Nenhuma visita')
		expect(renderToStaticMarkup(<AbaHistorico subtitulo="" total={0} eventos={[]} />)).toContain(
			'Nada registrado',
		)
	})
})
