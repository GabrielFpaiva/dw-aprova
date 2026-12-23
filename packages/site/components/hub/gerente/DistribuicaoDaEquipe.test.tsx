import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PessoaNaDistribuicao, RegrasDaDistribuicao } from '@/lib/hub/distribuicao'
import { DistribuicaoDaEquipe } from './DistribuicaoDaEquipe'

const REGRAS: RegrasDaDistribuicao = {
	prazoDoAceiteMinutos: 5,
	tentativas: 3,
	abreAs: 8,
	fechaAs: 20,
	cobrancaMinutos: 60,
	avisoAGerenteMinutos: 180,
	perdidosParaPausar: 2,
	semNinguemMinutos: 10,
}
const AGORA = new Date('2026-12-21T10:00:00-03:00')
const EQUIPE: PessoaNaDistribuicao[] = [
	{
		id: 'a',
		nome: 'Ana Lima',
		situacao: 'RECEBENDO',
		pausadaAte: null,
		leadsHoje: 3,
		tempoDeAceiteSegundos: 80,
		aguardandoAceite: true,
	},
	{
		id: 'b',
		nome: 'Bruno Melo',
		situacao: 'PAUSADO_SOZINHO',
		pausadaAte: '2026-12-22T11:00:00.000Z',
		leadsHoje: 0,
		tempoDeAceiteSegundos: null,
		aguardandoAceite: false,
	},
]

const tela = (props: Partial<Parameters<typeof DistribuicaoDaEquipe>[0]> = {}) =>
	renderToStaticMarkup(
		<DistribuicaoDaEquipe equipe={EQUIPE} regras={REGRAS} agora={AGORA} aoAgir={() => {}} {...props} />,
	)

/** A distribuição vista pela gerente (21/12): a equipe, a situação de cada um, a ação por linha e as regras. */
describe('hub · distribuição automática na Equipe da gerente', () => {
	it('lista cada corretor com a situação, os leads de hoje e o tempo de aceite', () => {
		const html = tela()
		expect(html).toContain('Distribuição automática')
		expect(html).toContain('Ana Lima')
		expect(html).toContain('Recebendo')
		expect(html).toContain('com lead para aceitar')
		expect(html).toContain('1 min 20 s')
		expect(html).toContain('Pausado sem resposta')
		expect(html).toContain('até amanhã, 8h')
	})

	it('a ação da linha: pausar quem recebe, voltar quem está pausado; marcar para o lote', () => {
		const html = tela()
		expect(html).toContain('>Pausar<')
		expect(html).toContain('Voltar a receber')
		expect(html).toContain('aria-label="Marcar Ana Lima"')
		// sem ninguém marcado, nada do lote à vista
		expect(html).not.toContain('data-slot="acoes-em-lote"')
	})

	it('o filtro da situação só mostra as que existem, com a contagem', () => {
		const html = tela()
		expect(html).toContain('Todos')
		expect(html).toContain('Pausado sem resposta')
		expect(html).not.toContain('Pausado pela gerente')
		expect(html).toContain('placeholder="Buscar corretor"')
	})

	it('as regras ficam à vista, sem edição', () => {
		const html = tela()
		expect(html).toContain('Regras em vigor')
		expect(html).toContain('5 minutos por corretor')
		expect(html).toContain('quem não responde 2 leads seguidos sai até o dia seguinte')
		expect(html).toContain('fale com a equipe técnica')
		expect(html).not.toContain('<input type="number"')
	})

	it('a ação em andamento gira só no link dela', () => {
		const html = tela({ ocupada: 'b:VOLTAR' })
		expect(html).toContain('aria-busy="true"')
	})
})
