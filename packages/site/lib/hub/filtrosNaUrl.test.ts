import { describe, expect, it } from 'bun:test'
import {
	caminhoComFiltros,
	casaComTexto,
	comFiltros,
	comTodos,
	criarTrocaDeFiltros,
	lerFiltro,
	lerId,
	lerTexto,
	opcoesDaLeitura,
	opcoesDePeriodo,
	rotuloDoFiltro,
	textoDaBusca,
} from './filtrosNaUrl'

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

	it('lerId só aceita um uuid: outro texto iria à API e voltaria 400, com a tela no erro', () => {
		const id = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
		expect(lerId(consulta(`empreendimento=${id}`), 'empreendimento')).toBe(id)
		expect(lerId(consulta('empreendimento=vista'), 'empreendimento')).toBeNull()
		// com a forma de uuid, mas fora da versão e da variante do RFC: o `z.uuid()` da API recusa (#153)
		expect(
			lerId(consulta('empreendimento=aaaaaaaa-aaaa-9aaa-0aaa-aaaaaaaaaaaa'), 'empreendimento'),
		).toBeNull()
		expect(
			lerId(consulta('empreendimento=1d4c8b72-3e5f-4a69-1b80-2c7d1e5f6a3b'), 'empreendimento'),
		).toBeNull()
		// o nil e o max o `z.uuid()` aceita
		expect(lerId(consulta('e=00000000-0000-0000-0000-000000000000'), 'e')).toBe(
			'00000000-0000-0000-0000-000000000000',
		)
		expect(lerId(consulta(''), 'empreendimento')).toBeNull()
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
			expect(comFiltros('/dwhub/leads', consulta('aba=NOVO'), { busca: undefined })).toBe(
				'/dwhub/leads?aba=NOVO',
			)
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

		/**
		 * Revisar-pr da #153: as opções vêm da leitura, e o escolhido sai delas quando fica sem resultado
		 * (o último processo encerrou). O rótulo voltava a "todos" com o filtro valendo.
		 */
		it('escolha fora das opções, com o rótulo de ausente, diz que está escolhida sem resultado', () => {
			expect(
				rotuloDoFiltro(opcoes, 'z', 'Todos os empreendimentos', 'Empreendimento sem processo aberto'),
			).toBe('Empreendimento sem processo aberto')
			expect(
				rotuloDoFiltro(opcoes, null, 'Todos os empreendimentos', 'Empreendimento sem processo aberto'),
			).toBe('Todos os empreendimentos')
		})
	})

	it('comTodos põe a opção que limpa o filtro no topo da lista, com id vazio', () => {
		expect(comTodos('Todas as etapas', [{ id: 'CONFORME', rotulo: 'Em conformidade' }])).toEqual([
			{ id: '', rotulo: 'Todas as etapas' },
			{ id: 'CONFORME', rotulo: 'Em conformidade' },
		])
	})

	it('opcoesDePeriodo: os rótulos do seletor de período, na ordem que a API aceita', () => {
		expect(opcoesDePeriodo(['1', '7', '30'])).toEqual([
			{ id: '1', rotulo: 'Últimas 24 horas' },
			{ id: '7', rotulo: 'Últimos 7 dias' },
			{ id: '30', rotulo: 'Últimos 30 dias' },
		])
	})

	/** A busca local da A11 (pessoa) e da A10 (bloco ou número): listas que vêm inteiras e são curtas. */
	describe('casaComTexto', () => {
		it('sem texto, tudo casa', () => {
			expect(casaComTexto(['Rodrigo Caldas'], '  ')).toBe(true)
		})

		it('por trecho de qualquer campo, sem diferença de maiúsculas nem de acento', () => {
			expect(casaComTexto(['Mônica Araújo', 'monica@dw.com'], 'monica ara')).toBe(true)
			expect(casaComTexto(['Mônica Araújo', 'monica@dw.com'], '@DW.COM')).toBe(true)
			expect(casaComTexto(['Mônica Araújo', 'monica@dw.com'], 'rodrigo')).toBe(false)
		})

		it('campo nulo não casa nem quebra', () => {
			expect(casaComTexto([null, 'T2'], 't2')).toBe(true)
		})
	})

	it('opcoesDaLeitura: as opções que a API manda viram as do seletor', () => {
		expect(opcoesDaLeitura([{ id: 'e1', nome: 'Alto da Serra' }])).toEqual([
			{ id: 'e1', rotulo: 'Alto da Serra' },
		])
	})

	/**
	 * O site (Vercel) e a API (Render) sobem em momentos diferentes: por um tempo, a tela nova lê a
	 * API de antes, que não manda as opções. Sem elas, a tela fica com o seletor só com "todos", em vez
	 * de quebrar inteira.
	 */
	it('opcoesDaLeitura: sem a lista (API de antes do deploy), nenhuma opção, sem quebrar', () => {
		expect(opcoesDaLeitura(undefined)).toEqual([])
	})

	/**
	 * As buscas da API recusam mais de 100 letras (`busca: z.string().trim().max(100)`): um texto
	 * colado maior ia à API, voltava 400 e a tela inteira caía no erro.
	 */
	it('textoDaBusca apara e corta no que a API aceita', () => {
		expect(textoDaBusca('  Ana  ')).toBe('Ana')
		expect(textoDaBusca(` ${'a'.repeat(150)} `)).toHaveLength(100)
	})

	/**
	 * Revisar-pr da #153: o router demora a pôr na URL o `replace` da busca. Trocar um filtro nesse
	 * meio partia da URL velha e apagava a busca. A troca parte do que ela mesma mandou, até a URL
	 * mudar.
	 */
	describe('criarTrocaDeFiltros', () => {
		const nova = criarTrocaDeFiltros

		it('com a busca ainda a caminho, o filtro novo a mantém', () => {
			const trocar = nova()
			const antes = consulta('aba=A')
			expect(trocar('/r', antes, { busca: 'Ana' })).toBe('/r?aba=A&busca=Ana')
			// o router ainda não mudou a URL
			expect(trocar('/r', antes, { etapa: 'X' })).toBe('/r?aba=A&busca=Ana&etapa=X')
		})

		/** Task 42: trocar de aba, de filtro ou de busca volta à primeira página; a página só anda por ela. */
		it('trocar um filtro tira a página; trocar a página a mantém com os filtros', () => {
			const trocar = nova()
			expect(trocar('/r', consulta('aba=A&pagina=3'), { aba: 'B' })).toBe('/r?aba=B')
			expect(nova()('/r', consulta('aba=A&pagina=3'), { busca: 'Ana' })).toBe('/r?aba=A&busca=Ana')
			expect(nova()('/r', consulta('aba=A'), { pagina: '2' })).toBe('/r?aba=A&pagina=2')
			// a primeira página não vai na URL
			expect(nova()('/r', consulta('aba=A&pagina=2'), { pagina: null })).toBe('/r?aba=A')
		})

		it('quando a URL chega, é dela que a próxima troca parte', () => {
			const trocar = nova()
			trocar('/r', consulta('aba=A'), { busca: 'Ana' })
			trocar.observar(consulta('aba=A&busca=Ana'))
			expect(trocar('/r', consulta('aba=A&busca=Ana'), { aba: null })).toBe('/r?busca=Ana')
		})

		it('a URL mudada por outro (a navbar, o Voltar) descarta o que ia a caminho', () => {
			const trocar = nova()
			trocar('/r', consulta('aba=A'), { busca: 'Ana' })
			trocar.observar(consulta(''))
			expect(trocar('/r', consulta(''), { etapa: 'Y' })).toBe('/r?etapa=Y')
		})

		/**
		 * Revisar-pr da #165: a escrita chegou e a navbar levou a URL de volta ao que era antes dela. Só
		 * comparar com a URL de partida tomava isso por "ainda a caminho", e a busca voltava.
		 */
		it('a escrita que chegou e foi desfeita pela navbar não volta na próxima troca', () => {
			const trocar = nova()
			trocar('/r', consulta(''), { busca: 'Ana' })
			trocar.observar(consulta('busca=Ana'))
			trocar.observar(consulta(''))
			expect(trocar('/r', consulta(''), { aba: 'EM_NEGOCIACAO' })).toBe('/r?aba=EM_NEGOCIACAO')
		})

		/** Revisar-pr da #165: com duas escritas em voo, a chegada da primeira não perde a segunda. */
		it('a chegada da primeira de duas escritas mantém a segunda', () => {
			const trocar = nova()
			trocar('/r', consulta(''), { busca: 'Ana' })
			trocar('/r', consulta(''), { aba: 'X' })
			trocar.observar(consulta('busca=Ana'))
			expect(trocar('/r', consulta('busca=Ana'), { etapa: 'Y' })).toBe('/r?busca=Ana&aba=X&etapa=Y')
		})

		/**
		 * Revisar-pr da #167: o mesmo destino duas vezes na fila (a busca apagada e redigitada antes de
		 * a URL andar). A chegada do último descarta tudo até ele, e não só até o primeiro igual.
		 */
		it('o destino repetido que chega descarta tudo até a última vez em que foi mandado', () => {
			const trocar = nova()
			trocar('/r', consulta(''), { busca: 'A' })
			trocar('/r', consulta(''), { busca: null })
			trocar('/r', consulta(''), { busca: 'A' })
			trocar.observar(consulta('busca=A'))
			trocar.observar(consulta(''))
			expect(trocar('/r', consulta(''), { aba: 'X' })).toBe('/r?aba=X')
		})

		it('troca que não muda nada não navega', () => {
			expect(nova()('/r', consulta('aba=A'), { aba: 'A' })).toBeNull()
		})
	})
})
