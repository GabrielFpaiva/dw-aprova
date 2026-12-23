import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
	ABA_VENCENDO,
	ATRIBUICOES_DA_FILA,
	abaDaUrl,
	aListaEAFila,
	atribuicoesDaFila,
	CREDITOS_DA_FILA,
	caminhoDosLeadsDoGerente,
	indicadoresEmLinha,
	lerFiltrosDosLeads,
	ORDENS_DA_FILA,
	ORIGENS_DA_FILA,
	recortaPorPrazo,
	recorteNaTela,
	responsavelDeTodos,
	rotaDosLeads,
	subtituloDaFila,
	TRIAGENS_DA_FILA,
	textoDoCampoDeBusca,
	vazioDaFila,
} from './leadsDoGerente'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const consulta = (texto: string) => new URLSearchParams(texto)

/** Task 53: a fila de leads do Gerente, com aba, corretor e busca na URL. */
describe('hub · leads do Gerente', () => {
	describe('os filtros na URL', () => {
		/**
		 * O seletor de corretor saiu da A02 (review da #201): o `?corretor=` de um link antigo prenderia a fila a
		 * um corretor sem controle para tirar o filtro.
		 */
		it('lê a aba e a busca, e ignora o corretor de um link antigo', () => {
			expect(
				lerFiltrosDosLeads(consulta(`estado=CONTATO_PENDENTE&corretor=${CORRETOR}&busca=%20Ana%20`)),
			).toEqual({
				estado: 'CONTATO_PENDENTE',
				corretor: null,
				busca: 'Ana',
				triagem: null,
				atribuicao: null,
				origem: null,
				credito: null,
				ordem: null,
			})
		})

		it('ignora o que a API recusaria: estado fora da fila e corretor que não é uuid', () => {
			expect(lerFiltrosDosLeads(consulta('estado=SEM_POSSIBILIDADE&corretor=joao'))).toEqual({
				estado: null,
				corretor: null,
				busca: '',
				triagem: null,
				atribuicao: null,
				origem: null,
				credito: null,
				ordem: null,
			})
		})

		// a ordem vai sempre: a API sem ordem ordena pelo prazo, e a tela abre nos mais recentes (17/11)
		it('o caminho da API leva só o que está escolhido, com a busca cortada no que a API aceita', () => {
			expect(caminhoDosLeadsDoGerente({ estado: null, corretor: null, busca: '' })).toBe(
				'/hub/dono/leads?ordem=RECENTES',
			)
			expect(caminhoDosLeadsDoGerente({ estado: 'NOVO', corretor: CORRETOR, busca: 'Ana Paula' })).toBe(
				`/hub/dono/leads?estado=NOVO&corretor=${CORRETOR}&busca=Ana+Paula&ordem=RECENTES`,
			)
			expect(caminhoDosLeadsDoGerente({ estado: null, corretor: null, busca: 'a'.repeat(150) })).toBe(
				`/hub/dono/leads?busca=${'a'.repeat(100)}&ordem=RECENTES`,
			)
		})

		/** Review da task 53: a URL guarda a busca aparada, e o campo perdia o espaço que a pessoa digitou. */
		it('o campo só troca de texto quando a URL diz outra busca', () => {
			expect(textoDoCampoDeBusca('Ana ', 'Ana')).toBe('Ana ')
			expect(textoDoCampoDeBusca('Ana', 'Bruno')).toBe('Bruno')
			expect(textoDoCampoDeBusca('Ana ', '')).toBe('')
		})

		/** Task 72: a triagem e a atribuição também moram na URL, e o valor que a tela não conhece fica de fora. */
		it('lê a triagem e a atribuição; o valor desconhecido fica de fora', () => {
			expect(lerFiltrosDosLeads(consulta('triagem=NAO_TRIADO&atribuicao=AGUARDANDO_ACEITE'))).toMatchObject({
				triagem: 'NAO_TRIADO',
				atribuicao: 'AGUARDANDO_ACEITE',
			})
			expect(lerFiltrosDosLeads(consulta('triagem=NOME_SUJO&atribuicao=SEM_CORRETOR'))).toMatchObject({
				triagem: 'NOME_SUJO',
				atribuicao: 'SEM_CORRETOR',
			})
			expect(lerFiltrosDosLeads(consulta('triagem=NOME_BONITO&atribuicao=QUALQUER'))).toMatchObject({
				triagem: null,
				atribuicao: null,
			})
		})

		it('a triagem e a atribuição vão à API e à rota da tela', () => {
			const filtros = {
				estado: null,
				corretor: null,
				busca: '',
				triagem: 'DELEGADA',
				atribuicao: 'SEM_CORRETOR',
			} as const
			expect(caminhoDosLeadsDoGerente(filtros)).toBe(
				'/hub/dono/leads?triagem=DELEGADA&atribuicao=SEM_CORRETOR&ordem=RECENTES',
			)
			expect(rotaDosLeads(filtros)).toBe('/dwhub/leads/lista?triagem=DELEGADA&atribuicao=SEM_CORRETOR')
		})

		/** As opções são as do `FILTROS_DE_TRIAGEM`/`FILTROS_DE_ATRIBUICAO` da API, na mesma ordem. */
		it('as opções de triagem e de atribuição são as que a API aceita', () => {
			const fonte = readFileSync(
				join(import.meta.dir, '..', '..', '..', 'api', 'src', 'hub', 'repositories', 'LeiturasDoHub.ts'),
				'utf-8',
			)
			const lista = (nome: string) => {
				const bloco = (
					fonte.match(new RegExp(`export const ${nome} = \\[([^\\]]+)\\]`)) as RegExpMatchArray
				)[1] as string
				return [...bloco.matchAll(/(?:TriagemDoLead\.|')([A-Z_]+)/g)].map(m => m[1])
			}
			expect(TRIAGENS_DA_FILA.map(o => o.id as string)).toEqual(lista('FILTROS_DE_TRIAGEM') as string[])
			expect(ATRIBUICOES_DA_FILA.map(o => o.id as string)).toEqual(lista('FILTROS_DE_ATRIBUICAO') as string[])
			// task 76: o estado completo do envio, na ordem da API
			expect(ATRIBUICOES_DA_FILA.map(o => o.rotulo)).toEqual([
				'Sem corretor',
				'Aguardando aceite',
				'Envio aceito',
				'Envio expirado',
				'Envio recusado',
			])
			expect(TRIAGENS_DA_FILA.map(o => o.rotulo)).toEqual([
				'Nada consta',
				'Com restrição',
				'Pendente',
				'Carta com outro correspondente',
				'Outro',
				'Não triado',
				'Delegada a um correspondente',
			])
		})

		it('a rota da tela guarda os mesmos filtros', () => {
			expect(rotaDosLeads({ estado: null, corretor: null, busca: '' })).toBe('/dwhub/leads/lista')
			expect(rotaDosLeads({ estado: 'RECUPERADO', corretor: null, busca: '' })).toBe(
				'/dwhub/leads/lista?estado=RECUPERADO',
			)
		})
	})

	/** 125-D (C-20): a linha de texto do pen no lugar dos três cartões, com os números da leitura. */
	it('a linha de indicadores diz os números da leitura, no singular e no plural', () => {
		const indicadores = {
			naFila: 34,
			novosNaSemana: 8,
			contatoPendente: 12,
			vencendoOPrazo: 4,
			recuperadosNoMes: 19,
			recuperadosSobreContatados: 56,
		}
		const texto = (i: typeof indicadores) =>
			indicadoresEmLinha(i)
				.map(t => `${t.numero} ${t.rotulo}`)
				.join(' · ')
		expect(texto(indicadores)).toBe(
			'34 na fila · 8 novos esta semana · 4 vencendo o prazo · 19 recuperados no mês (56%)',
		)
		expect(texto({ ...indicadores, novosNaSemana: 1, recuperadosNoMes: 1 })).toBe(
			'34 na fila · 1 novo esta semana · 4 vencendo o prazo · 1 recuperado no mês (56%)',
		)
		// só o "vencendo o prazo" com lead é vermelho: com zero, nada vence
		expect(indicadoresEmLinha(indicadores).map(t => t.urgente)).toEqual([false, false, true, false])
		expect(indicadoresEmLinha({ ...indicadores, vencendoOPrazo: 0 }).map(t => t.urgente)).toEqual([
			false,
			false,
			false,
			false,
		])
	})

	/** 125-D (C-21, D-3): na API a aba "Vencendo o prazo" é `prazo=VENCENDO`, sem `estado`; na URL da tela, `estado=VENCENDO`. */
	it('a aba Vencendo o prazo chama a API com prazo=VENCENDO e sem estado', () => {
		const vencendo = { estado: ABA_VENCENDO, corretor: null, busca: '' } as const
		expect(caminhoDosLeadsDoGerente(vencendo)).toBe('/hub/dono/leads?prazo=VENCENDO&ordem=RECENTES')
		expect(caminhoDosLeadsDoGerente({ ...vencendo, busca: 'Ana', triagem: 'NAO_TRIADO' })).toBe(
			'/hub/dono/leads?prazo=VENCENDO&busca=Ana&triagem=NAO_TRIADO&ordem=RECENTES',
		)
		expect(caminhoDosLeadsDoGerente(vencendo)).not.toContain('estado=')
		// a URL da tela guarda a aba pela chave das abas
		expect(rotaDosLeads(vencendo)).toBe('/dwhub/leads/lista?estado=VENCENDO')
		expect(lerFiltrosDosLeads(consulta('estado=VENCENDO'))).toMatchObject({ estado: 'VENCENDO' })
		// as outras abas seguem com `estado`, sem `prazo`
		expect(caminhoDosLeadsDoGerente({ ...vencendo, estado: 'NOVO' })).toBe(
			'/hub/dono/leads?estado=NOVO&ordem=RECENTES',
		)
	})

	/**
	 * 125-D (C-21, L-6): o sinal da aba é a **chave** `prazo` no `recorte`. A API de antes já manda o `recorte`, com as
	 * cinco chaves de hoje e sem `prazo`: a aba apareceria e mostraria a fila inteira como se fosse a dos vencendo.
	 */
	it('a API de antes, com o recorte de 5 chaves, não mostra a aba Vencendo o prazo', () => {
		const deAntes = { triagem: null, atribuicao: null, origem: null, credito: null, ordem: 'RECENTES' }
		expect(recortaPorPrazo(deAntes)).toBe(false)
		expect(recortaPorPrazo(undefined)).toBe(false)
		// a API nova manda a chave, nula ou não
		expect(recortaPorPrazo({ ...deAntes, prazo: null })).toBe(true)
		expect(recortaPorPrazo({ ...deAntes, prazo: 'VENCENDO' })).toBe(true)
		// `estado=VENCENDO` na URL com a API de antes cai em Todos; com a API nova, fica
		expect(abaDaUrl('VENCENDO', deAntes)).toBeNull()
		expect(abaDaUrl('VENCENDO', { ...deAntes, prazo: 'VENCENDO' })).toBe('VENCENDO')
		expect(abaDaUrl('VENCENDO', undefined)).toBeNull()
		expect(abaDaUrl('NOVO', deAntes)).toBe('NOVO')
		expect(abaDaUrl(null, deAntes)).toBeNull()
	})

	it('o subtítulo da fila diz o prazo que a G05 tem agora', () => {
		expect(subtituloDaFila(2)).toBe('Vencendo o prazo de 2 dias primeiro, depois o mais antigo')
		expect(subtituloDaFila(1)).toBe('Vencendo o prazo de 1 dia primeiro, depois o mais antigo')
	})

	/** 125-D (C-21): a aba que esvazia diz que não há lead vencendo, não que a fila está vazia. */
	it('vazioDaFila na aba Vencendo diz Nenhum lead vencendo o prazo.', () => {
		const nada = { estado: null, corretor: null, busca: '' }
		expect(vazioDaFila({ ...nada, estado: 'VENCENDO' })).toBe('Nenhum lead vencendo o prazo.')
		// a busca e os filtros esvaziam por eles: a frase deles pesa mais
		expect(vazioDaFila({ ...nada, estado: 'VENCENDO', busca: 'Ana' })).toBe(
			'Nenhum lead com esse nome ou CPF.',
		)
		expect(vazioDaFila({ ...nada, estado: 'VENCENDO', origem: 'SITE' })).toBe(
			'Nenhum lead com esses filtros.',
		)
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
		// task 72: a triagem e a atribuição esvaziam a fila pelo recorte, com ou sem corretor e aba
		expect(vazioDaFila({ ...nada, triagem: 'NAO_TRIADO' })).toBe('Nenhum lead com esses filtros.')
		expect(vazioDaFila({ ...nada, estado: 'NOVO', corretor: CORRETOR, atribuicao: 'SEM_CORRETOR' })).toBe(
			'Nenhum lead com esses filtros.',
		)
	})

	/**
	 * Review da #192: a tela conferia só que o `recorte` existe. O filtro pedido na URL conta como
	 * aplicado só quando a leitura diz que aplicou aquele mesmo valor; senão a tela mostra "Todas".
	 */
	describe('o recorte que a leitura aplicou', () => {
		const nada = { estado: null, corretor: null, busca: '' }
		it('sem o `recorte` (a API de antes), nenhum filtro na tela', () => {
			expect(recorteNaTela({ ...nada, triagem: 'NAO_TRIADO' }, undefined)).toBeNull()
		})

		it('o valor pedido e aplicado aparece; o que a leitura não aplicou, não', () => {
			expect(
				recorteNaTela(
					{ ...nada, triagem: 'NAO_TRIADO', atribuicao: 'SEM_CORRETOR' },
					{ triagem: 'NAO_TRIADO', atribuicao: null },
				),
			).toMatchObject({ triagem: 'NAO_TRIADO', atribuicao: null })
			expect(
				recorteNaTela({ ...nada, triagem: 'NAO_TRIADO' }, { triagem: 'NOME_SUJO', atribuicao: null }),
			).toMatchObject({ triagem: null, atribuicao: null })
			expect(recorteNaTela(nada, { triagem: null, atribuicao: null })).toMatchObject({
				triagem: null,
				atribuicao: null,
			})
		})

		/**
		 * P2 da revisão final da 125-A: a escolha no painel se desfazia enquanto a lista relia (a leitura velha, à vista,
		 * não aplicou o filtro novo). Com a lista do caminho anterior à vista, vale o pedido em voo, o da URL; o eco do
		 * `recorte` volta a decidir quando a leitura do pedido chega (`doCaminhoAnterior` falso).
		 */
		it('com a leitura do caminho anterior à vista, o filtro da URL é o que a tela mostra escolhido', () => {
			const velha = { triagem: null, atribuicao: null, origem: null, credito: null, ordem: 'RECENTES' }
			const pedido = {
				...nada,
				triagem: 'NAO_TRIADO',
				atribuicao: 'SEM_CORRETOR',
				origem: 'INSTAGRAM',
				credito: 'RECUSADO',
			} as const
			expect(recorteNaTela(pedido, velha, true)).toEqual({
				triagem: 'NAO_TRIADO',
				atribuicao: 'SEM_CORRETOR',
				origem: 'INSTAGRAM',
				credito: 'RECUSADO',
				comOrigemECredito: true,
				// a ordem é a da lista à vista, a velha
				ordem: 'RECENTES',
				comOrdem: true,
			})
			// a leitura do pedido que chegou: o eco decide, e o que a API não aplicou volta para "Todas"
			expect(recorteNaTela(pedido, velha, false)).toMatchObject({
				triagem: null,
				atribuicao: null,
				origem: null,
				credito: null,
			})
			expect(recorteNaTela(pedido, velha)).toMatchObject({ triagem: null, credito: null })
			// sem o `recorte` (a API de antes), a tela não oferece os filtros nem durante a releitura
			expect(recorteNaTela(pedido, undefined, true)).toBeNull()
			// sem filtro na URL, nada a mostrar escolhido
			expect(recorteNaTela(nada, velha, true)).toMatchObject({ triagem: null, credito: null })
		})

		/** A lista filtrada não é a fila: um lead some dela sem sair da fila (review da #192). */
		it('a lista é a fila inteira só sem filtro nenhum aplicado', () => {
			const inteiro = { triagem: null, atribuicao: null }
			const toda = { linhas: 3, naFila: 3 }
			expect(aListaEAFila(nada, inteiro, toda)).toBe(true)
			expect(aListaEAFila(nada, undefined, toda)).toBe(true)
			// a API de antes ignora a triagem da URL: a lista é a fila
			expect(aListaEAFila({ ...nada, triagem: 'NAO_TRIADO' }, undefined, toda)).toBe(true)
			expect(
				aListaEAFila({ ...nada, triagem: 'NAO_TRIADO' }, { ...inteiro, triagem: 'NAO_TRIADO' }, toda),
			).toBe(false)
			expect(aListaEAFila(nada, { ...inteiro, atribuicao: 'SEM_CORRETOR' }, toda)).toBe(false)
			expect(aListaEAFila({ ...nada, estado: 'NOVO' }, inteiro, toda)).toBe(false)
			expect(aListaEAFila({ ...nada, corretor: CORRETOR }, inteiro, toda)).toBe(false)
			expect(aListaEAFila({ ...nada, busca: 'Ana' }, inteiro, toda)).toBe(false)
		})

		/**
		 * Segundo review da #192: a lista vem cortada em 50 linhas (`LINHAS_DA_FILA`), e a fila pode ter mais.
		 * O lead que desceu para a 51ª posição sumiu da lista sem sair da fila.
		 */
		it('a lista cortada não é a fila, mesmo sem filtro', () => {
			const inteiro = { triagem: null, atribuicao: null }
			expect(aListaEAFila(nada, inteiro, { linhas: 50, naFila: 73 })).toBe(false)
			expect(aListaEAFila(nada, inteiro, { linhas: 50, naFila: 50 })).toBe(true)
			expect(aListaEAFila(nada, inteiro, { linhas: 0, naFila: 0 })).toBe(true)
		})
	})

	/** Task 76: origem e crédito, a partir da leitura que os aplica. */
	describe('origem e crédito do lead (task 76)', () => {
		const nada = { estado: null, corretor: null, busca: '' }

		it('lê a origem e o crédito da URL, e ignora o que a API não conhece', () => {
			expect(lerFiltrosDosLeads(consulta('origem=INSTAGRAM&credito=RECUSADO'))).toMatchObject({
				origem: 'INSTAGRAM',
				credito: 'RECUSADO',
			})
			expect(lerFiltrosDosLeads(consulta('origem=TELEGRAM&credito=TALVEZ'))).toMatchObject({
				origem: null,
				credito: null,
			})
		})

		it('vão à API e à rota da tela, depois dos filtros de antes', () => {
			const filtros = {
				...nada,
				atribuicao: 'EXPIRADO',
				origem: 'SEM_ORIGEM',
				credito: 'APROVADO_30',
			} as const
			expect(caminhoDosLeadsDoGerente(filtros)).toBe(
				'/hub/dono/leads?atribuicao=EXPIRADO&origem=SEM_ORIGEM&credito=APROVADO_30&ordem=RECENTES',
			)
			expect(rotaDosLeads(filtros)).toBe(
				'/dwhub/leads/lista?atribuicao=EXPIRADO&origem=SEM_ORIGEM&credito=APROVADO_30',
			)
		})

		/** As opções são as do `FILTROS_DE_ORIGEM` e `FILTROS_DE_CREDITO_DO_LEAD` da API, na mesma ordem. */
		it('as opções são as que a API aceita', () => {
			const fonte = readFileSync(
				join(import.meta.dir, '..', '..', '..', 'api', 'src', 'hub', 'repositories', 'LeiturasDoHub.ts'),
				'utf-8',
			)
			const enums = readFileSync(
				join(import.meta.dir, '..', '..', '..', 'api', 'src', 'financiamento', 'enums', 'index.ts'),
				'utf-8',
			)
			const resultados = [
				...(
					(enums.match(/export enum ResultadoAnaliseCredito \{([^}]+)\}/) as RegExpMatchArray)[1] as string
				).matchAll(/^\s*([A-Z_0-9]+) =/gm),
			].map(m => m[1])
			expect(CREDITOS_DA_FILA.map(o => o.id as string)).toEqual(resultados as string[])
			expect(fonte).toContain(
				"export const FILTROS_DE_ORIGEM = [...Object.values(OrigemDoLead), 'SEM_ORIGEM']",
			)
			expect(ORIGENS_DA_FILA.map(o => o.id as string)).toEqual([
				'INDICACAO',
				'PLANTAO_LOJA',
				'INSTAGRAM',
				'FACEBOOK',
				'WHATSAPP',
				'SITE',
				'OUTRO',
				'SEM_ORIGEM',
			])
		})

		it('a tela mostra os dois escolhidos só se a leitura os aplicou; sem o campo, não os oferece', () => {
			const aplicado = { triagem: null, atribuicao: null, origem: 'INSTAGRAM', credito: null }
			expect(recorteNaTela({ ...nada, origem: 'INSTAGRAM', credito: 'RECUSADO' }, aplicado)).toEqual({
				triagem: null,
				atribuicao: null,
				origem: 'INSTAGRAM',
				credito: null,
				comOrigemECredito: true,
				ordem: null,
				comOrdem: false,
			})
			// a API da task 72 manda o recorte sem origem nem crédito: a lista vem sem eles, e a tela não os oferece
			expect(
				recorteNaTela({ ...nada, origem: 'INSTAGRAM' }, { triagem: null, atribuicao: null }),
			).toMatchObject({ origem: null, credito: null, comOrigemECredito: false })
		})

		/**
		 * Review da #197: com a API de antes da 76, o aceito, o expirado e o recusado iam à API, ela os descartava
		 * calada e o seletor voltava para "Toda atribuição" sem filtrar. O seletor só os oferece com a API que os
		 * aplica (o mesmo sinal da origem e do crédito).
		 */
		it('o estado completo do envio só entra no seletor com a API que o aplica', () => {
			expect(atribuicoesDaFila(false).map(o => o.id)).toEqual(['SEM_CORRETOR', 'AGUARDANDO_ACEITE'])
			expect(atribuicoesDaFila(true)).toEqual(ATRIBUICOES_DA_FILA)
		})

		it('a lista filtrada pela origem ou pelo crédito não é a fila', () => {
			const toda = { linhas: 3, naFila: 3 }
			const inteiro = { triagem: null, atribuicao: null, origem: null, credito: null }
			expect(aListaEAFila(nada, inteiro, toda)).toBe(true)
			expect(aListaEAFila(nada, { ...inteiro, origem: 'SITE' }, toda)).toBe(false)
			expect(aListaEAFila(nada, { ...inteiro, credito: 'RECUSADO' }, toda)).toBe(false)
		})

		it('a frase do vazio diz que são os filtros', () => {
			expect(vazioDaFila({ ...nada, origem: 'SITE' })).toBe('Nenhum lead com esses filtros.')
			expect(vazioDaFila({ ...nada, credito: 'RECUSADO' })).toBe('Nenhum lead com esses filtros.')
		})
	})
})

/**
 * Task 95 (reunião de 08/10) e o botão "Mais recentes / Mais antigos" (pedido da Jhulyenne, 17/11): a ordem mora
 * na URL como os filtros (`?ordem=ANTIGOS`) e vai à API, que ordena. Sem ordem na URL, os mais recentes: o lead
 * cadastrado por último ficava na última página. A API de antes ignora o parâmetro: sem o `ordem` no `recorte`,
 * a tela não oferece o botão, em vez de mostrar uma ordem que não ordena (review da #197).
 */
describe('hub · ordem da fila do Gerente (task 95)', () => {
	const nada = { estado: null, corretor: null, busca: '' }

	it('lê a ordem da URL e ignora a que não conhece', () => {
		expect(lerFiltrosDosLeads(consulta('ordem=RECENTES')).ordem).toBe('RECENTES')
		expect(lerFiltrosDosLeads(consulta('ordem=ANTIGOS')).ordem).toBe('ANTIGOS')
		expect(lerFiltrosDosLeads(consulta('ordem=QUALQUER')).ordem).toBeNull()
		expect(lerFiltrosDosLeads(consulta('')).ordem).toBeNull()
	})

	it('sem ordem escolhida, pede à API os mais recentes; a URL da tela só guarda a que não é a padrão', () => {
		expect(caminhoDosLeadsDoGerente(nada)).toBe('/hub/dono/leads?ordem=RECENTES')
		expect(rotaDosLeads(nada)).toBe('/dwhub/leads/lista')
		const recentes = { ...nada, estado: 'NOVO' as const, ordem: 'RECENTES' as const }
		expect(caminhoDosLeadsDoGerente(recentes)).toBe('/hub/dono/leads?estado=NOVO&ordem=RECENTES')
		expect(rotaDosLeads(recentes)).toBe('/dwhub/leads/lista?estado=NOVO')
		const antigos = { ...nada, estado: 'NOVO' as const, ordem: 'ANTIGOS' as const }
		expect(caminhoDosLeadsDoGerente(antigos)).toBe('/hub/dono/leads?estado=NOVO&ordem=ANTIGOS')
		expect(rotaDosLeads(antigos)).toBe('/dwhub/leads/lista?estado=NOVO&ordem=ANTIGOS')
	})

	it('as ordens são as que a API aceita', () => {
		const fonte = readFileSync(
			join(import.meta.dir, '..', '..', '..', 'api', 'src', 'hub', 'repositories', 'LeiturasDoHub.ts'),
			'utf-8',
		)
		const bloco = (fonte.match(/export const ORDENS_DA_FILA = \[([^\]]+)\]/) as RegExpMatchArray)[1] as string
		expect(ORDENS_DA_FILA.map(o => o.id as string)).toEqual(
			[...bloco.matchAll(/'([A-Z_]+)'/g)].map(m => m[1]),
		)
	})

	it('a aba Vencendo o prazo do site é o valor que a API aceita', () => {
		const fonte = readFileSync(
			join(import.meta.dir, '..', '..', '..', 'api', 'src', 'hub', 'repositories', 'LeiturasDoHub.ts'),
			'utf-8',
		)
		const bloco = (
			fonte.match(/export const FILTROS_DE_PRAZO = \[([^\]]+)\]/) as RegExpMatchArray
		)[1] as string
		expect([ABA_VENCENDO as string]).toEqual([...bloco.matchAll(/'([A-Z_]+)'/g)].map(m => m[1]))
	})

	it('a tela diz a ordem que a leitura aplicou; sem o campo, não oferece o botão', () => {
		const inteiro = { triagem: null, atribuicao: null, origem: null, credito: null }
		expect(recorteNaTela({ ...nada, ordem: 'ANTIGOS' }, { ...inteiro, ordem: 'ANTIGOS' })).toMatchObject({
			ordem: 'ANTIGOS',
			comOrdem: true,
		})
		// a leitura velha à vista enquanto a nova lê: ainda a ordem dela
		expect(recorteNaTela({ ...nada, ordem: 'ANTIGOS' }, { ...inteiro, ordem: 'RECENTES' })).toMatchObject({
			ordem: 'RECENTES',
			comOrdem: true,
		})
		expect(recorteNaTela(nada, { ...inteiro, ordem: null })).toMatchObject({ ordem: null, comOrdem: true })
		// a API de antes da 95 não manda `ordem`
		expect(recorteNaTela({ ...nada, ordem: 'RECENTES' }, inteiro)).toMatchObject({
			ordem: null,
			comOrdem: false,
		})
	})

	it('o subtítulo do painel diz a ordem aplicada', () => {
		expect(subtituloDaFila(2, 'RECENTES')).toBe('Mais recentes primeiro')
		expect(subtituloDaFila(2, 'ANTIGOS')).toBe('Mais antigos primeiro')
		expect(subtituloDaFila(2, null)).toBe('Vencendo o prazo de 2 dias primeiro, depois o mais antigo')
	})

	it('ordenar não recorta: a lista em outra ordem ainda é a fila inteira', () => {
		const inteiro = { triagem: null, atribuicao: null, origem: null, credito: null, ordem: 'RECENTES' }
		expect(aListaEAFila({ ...nada, ordem: 'RECENTES' }, inteiro, { linhas: 3, naFila: 3 })).toBe(true)
		expect(
			aListaEAFila({ ...nada, ordem: 'ANTIGOS' }, { ...inteiro, ordem: 'ANTIGOS' }, { linhas: 3, naFila: 3 }),
		).toBe(true)
	})
})

/** Review da #201: o envio em lote não oferece o corretor que já é o responsável de todos os marcados. */
describe('responsavelDeTodos', () => {
	it('é o corretor quando todos os leads são dele', () => {
		expect(responsavelDeTodos([{ corretorId: 'c1' }, { corretorId: 'c1' }])).toBe('c1')
	})

	it('é nulo com responsáveis diferentes, algum sem corretor ou lista vazia', () => {
		expect(responsavelDeTodos([{ corretorId: 'c1' }, { corretorId: 'c2' }])).toBeNull()
		expect(responsavelDeTodos([{ corretorId: 'c1' }, { corretorId: null }])).toBeNull()
		expect(responsavelDeTodos([{ corretorId: 'c1' }, {}])).toBeNull()
		expect(responsavelDeTodos([])).toBeNull()
	})
})
