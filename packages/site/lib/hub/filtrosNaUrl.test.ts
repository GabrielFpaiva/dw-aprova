import { describe, expect, it } from 'bun:test'
import { caminhoComFiltros, comFiltros, lerFiltro, lerTexto, rotuloDoFiltro } from './filtrosNaUrl'

const consulta = (texto: string) => new URLSearchParams(texto)

/**
 * Task 20: os filtros e as buscas das listas voltaram, e a tela os reflete na URL (`?etapa=`), para
 * recarregar, voltar e mandar o link sem perder o recorte.
 */
describe('hub · filtros na URL', () => {
	describe('lerFiltro', () => {
		const ETAPAS = ['FINANCIAMENTO', 'CONFORME'] as const

		it('devolve o valor quando ele é uma das opções', () => {
			expect(lerFiltro(consulta('etapa=CONFORME'), 'etapa', ETAPAS)).toBe('CONFORME')
		})

		it('valor fora da lista (URL editada à mão, opção que sumiu) é nenhum filtro', () => {
			expect(lerFiltro(consulta('etapa=QUALQUER'), 'etapa', ETAPAS)).toBeNull()
			expect(lerFiltro(consulta(''), 'etapa', ETAPAS)).toBeNull()
		})
	})

	it('lerTexto apara e devolve vazio sem a chave', () => {
		expect(lerTexto(consulta('busca=%20Thiago%20'), 'busca')).toBe('Thiago')
		expect(lerTexto(consulta(''), 'busca')).toBe('')
	})

	describe('comFiltros', () => {
		it('põe o filtro e mantém os outros', () => {
			expect(comFiltros('/dwhub/clientes', consulta('aba=SEM_NEGOCIACAO'), { busca: 'Ana' })).toBe(
				'/dwhub/clientes?aba=SEM_NEGOCIACAO&busca=Ana',
			)
		})

		it('troca o valor de quem já estava', () => {
			expect(comFiltros('/dwhub/clientes', consulta('aba=A&busca=Ana'), { aba: 'B' })).toBe(
				'/dwhub/clientes?aba=B&busca=Ana',
			)
		})

		it('null, vazio ou só espaço tiram a chave; sem nenhuma, a rota limpa', () => {
			expect(comFiltros('/dwhub/clientes', consulta('aba=A&busca=Ana'), { aba: null, busca: '  ' })).toBe(
				'/dwhub/clientes',
			)
		})

		it('undefined não mexe na chave', () => {
			expect(comFiltros('/dwhub/leads', consulta('aba=NOVO'), { busca: undefined })).toBe('/dwhub/leads?aba=NOVO')
		})

		it('o texto vai aparado e codificado', () => {
			expect(comFiltros('/dwhub/clientes', consulta(''), { busca: ' 529.982 & cia ' })).toBe(
				'/dwhub/clientes?busca=529.982+%26+cia',
			)
		})
	})

	describe('caminhoComFiltros', () => {
		it('só os filtros com valor viram parâmetro da API, na ordem dada', () => {
			expect(
				caminhoComFiltros('/hub/admin/clientes', { aba: 'EM_NEGOCIACAO', corretorId: null, busca: '' }),
			).toBe('/hub/admin/clientes?aba=EM_NEGOCIACAO')
		})

		it('sem filtro, o caminho sem "?": é a chave do cache que as outras telas já leem', () => {
			expect(caminhoComFiltros('/hub/corretor/visao-geral', { dias: undefined })).toBe(
				'/hub/corretor/visao-geral',
			)
		})
	})

	describe('rotuloDoFiltro', () => {
		const opcoes = [
			{ id: 'a', rotulo: 'Reserva do Vale' },
			{ id: 'b', rotulo: 'Alto da Serra' },
		]

		it('o rótulo da opção escolhida', () => {
			expect(rotuloDoFiltro(opcoes, 'b', 'Todos os empreendimentos')).toBe('Alto da Serra')
		})

		it('sem escolha, ou escolha que não está nas opções, o rótulo de "todos"', () => {
			expect(rotuloDoFiltro(opcoes, null, 'Todos os empreendimentos')).toBe('Todos os empreendimentos')
			expect(rotuloDoFiltro(opcoes, 'z', 'Todos os empreendimentos')).toBe('Todos os empreendimentos')
		})
	})
})
