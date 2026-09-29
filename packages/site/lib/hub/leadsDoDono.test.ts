import { describe, expect, it } from 'bun:test'
import {
	caminhoDosLeadsDoDono,
	detalhesDosIndicadores,
	lerFiltrosDosLeads,
	rotaDosLeads,
	subtituloDaFila,
	textoDoCampoDeBusca,
	vazioDaFila,
} from './leadsDoDono'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const consulta = (texto: string) => new URLSearchParams(texto)

/** Task 53: a fila de leads do Dono, com aba, corretor e busca na URL. */
describe('hub · leads do Dono', () => {
	describe('os filtros na URL', () => {
		it('lê a aba, o corretor e a busca', () => {
			expect(
				lerFiltrosDosLeads(consulta(`estado=CONTATO_PENDENTE&corretor=${CORRETOR}&busca=%20Ana%20`)),
			).toEqual({
				estado: 'CONTATO_PENDENTE',
				corretor: CORRETOR,
				busca: 'Ana',
			})
		})

		it('ignora o que a API recusaria: estado fora da fila e corretor que não é uuid', () => {
			expect(lerFiltrosDosLeads(consulta('estado=SEM_POSSIBILIDADE&corretor=joao'))).toEqual({
				estado: null,
				corretor: null,
				busca: '',
			})
		})

		it('o caminho da API leva só o que está escolhido, com a busca cortada no que a API aceita', () => {
			expect(caminhoDosLeadsDoDono({ estado: null, corretor: null, busca: '' })).toBe('/hub/dono/leads')
			expect(caminhoDosLeadsDoDono({ estado: 'NOVO', corretor: CORRETOR, busca: 'Ana Paula' })).toBe(
				`/hub/dono/leads?estado=NOVO&corretor=${CORRETOR}&busca=Ana+Paula`,
			)
			expect(caminhoDosLeadsDoDono({ estado: null, corretor: null, busca: 'a'.repeat(150) })).toBe(
				`/hub/dono/leads?busca=${'a'.repeat(100)}`,
			)
		})

		/** Review da task 53: a URL guarda a busca aparada, e o campo perdia o espaço que a pessoa digitou. */
		it('o campo só troca de texto quando a URL diz outra busca', () => {
			expect(textoDoCampoDeBusca('Ana ', 'Ana')).toBe('Ana ')
			expect(textoDoCampoDeBusca('Ana', 'Bruno')).toBe('Bruno')
			expect(textoDoCampoDeBusca('Ana ', '')).toBe('')
		})

		it('a rota da tela guarda os mesmos filtros', () => {
			expect(rotaDosLeads({ estado: null, corretor: null, busca: '' })).toBe('/dwhub/leads')
			expect(rotaDosLeads({ estado: 'RECUPERADO', corretor: null, busca: '' })).toBe(
				'/dwhub/leads?estado=RECUPERADO',
			)
		})
	})

	it('os detalhes dos indicadores, no singular e no plural', () => {
		const indicadores = {
			naFila: 34,
			novosNaSemana: 1,
			contatoPendente: 12,
			vencendoOPrazo: 4,
			recuperadosNoMes: 19,
			recuperadosSobreContatados: 56,
		}
		expect(detalhesDosIndicadores(indicadores)).toEqual({
			naFila: '1 novo esta semana',
			contatoPendente: '4 vencendo o prazo',
			recuperadosNoMes: '56% dos contatados',
		})
		expect(detalhesDosIndicadores({ ...indicadores, novosNaSemana: 8, vencendoOPrazo: 1 })).toMatchObject({
			naFila: '8 novos esta semana',
			contatoPendente: '1 vencendo o prazo',
		})
	})

	it('o subtítulo da fila diz o prazo que a G05 tem agora', () => {
		expect(subtituloDaFila(2)).toBe('Vencendo o prazo de 2 dias primeiro, depois o mais antigo')
		expect(subtituloDaFila(1)).toBe('Vencendo o prazo de 1 dia primeiro, depois o mais antigo')
	})

	it('a frase da fila vazia diz por que está vazia', () => {
		const nada = { estado: null, corretor: null, busca: '' }
		expect(vazioDaFila(nada)).toBe('Nenhum lead na fila.')
		expect(vazioDaFila({ ...nada, estado: 'NOVO' })).toBe('Nenhum lead nesta situação.')
		expect(vazioDaFila({ ...nada, corretor: CORRETOR })).toBe('Nenhum lead deste corretor.')
		expect(vazioDaFila({ ...nada, corretor: CORRETOR, estado: 'NOVO' })).toBe(
			'Nenhum lead deste corretor nesta situação.',
		)
		expect(vazioDaFila({ estado: 'NOVO', corretor: CORRETOR, busca: 'Ana' })).toBe(
			'Nenhum lead com esse nome ou CPF.',
		)
	})
})
