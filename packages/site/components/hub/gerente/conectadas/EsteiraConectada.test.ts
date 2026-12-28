import { describe, expect, it } from 'bun:test'
import { type EsteiraLida, leadsParaEnviar, lerFiltrosDaEsteira } from '@/lib/hub/esteira'
import { molduraNaTela, quadroNaTela } from './EsteiraConectada'

/** Quinta, 17/12/2026, 12h em Fortaleza. */
const AGORA = new Date('2026-12-17T12:00:00-03:00')
const MARINA = { id: '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f', nome: 'Marina Souza' }

const vazia = { agora: 0, noMes: 0, parados: 0, cartoes: [] }
const lida: EsteiraLida = {
	agora: AGORA.toISOString(),
	mes: '2026-12',
	contratosNoMes: 8,
	meta: 15,
	parados: 1,
	corretores: [MARINA],
	colunas: {
		TRIAGEM: {
			agora: 7,
			noMes: 148,
			parados: 1,
			cartoes: [
				{
					id: 'l1',
					nome: 'Ana Souza',
					motivo: 'CHEGOU',
					desde: '2026-12-15T12:00:00-03:00',
					parado: true,
					quando: null,
					quantidade: null,
					etapa: null,
					corretor: null,
					origem: { canal: 'SITE', campanha: null, anuncio: null },
				},
			],
		},
		CORRETOR: vazia,
		VISITA: vazia,
		CREDITO: vazia,
		CONTRATO: vazia,
	},
}
/** Task 130.5: o site novo sobe antes ou depois da API, e a de antes não manda a coluna. */
describe('hub · a coluna Duda na esteira', () => {
	it('a API de antes, sem `DUDA` nem `dudaRespondeEm`: a coluna fica vazia', () => {
		const quadro = quadroNaTela(lida, AGORA)
		expect(quadro.colunas.DUDA).toEqual({ agora: 0, noMes: '0 conversas no mês', cartoes: [] })
		expect(quadro.dudaRespondeEm).toBeNull()
	})

	it('o cartão da conversa não vai para o envio', () => {
		const [cartao] = lida.colunas.TRIAGEM.cartoes
		const conversa = {
			...cartao!,
			id: 'v1',
			motivo: 'CONVERSANDO',
			quantidade: 2,
			desde: AGORA.toISOString(),
		}
		const comDuda = {
			...lida,
			colunas: { ...lida.colunas, DUDA: { agora: 1, noMes: 1, parados: 0, cartoes: [conversa] } },
		}
		expect(quadroNaTela(comDuda, AGORA).colunas.DUDA.cartoes[0]).toMatchObject({
			situacao: 'Conversando',
			origem: 'respondendo agora',
			respostas: 2,
			podeEnviar: false,
		})
		expect(leadsParaEnviar(comDuda, { corretor: null, canal: null }).linhas.map(l => l.id)).not.toContain(
			'v1',
		)
	})
})

const naTela = (url = '') => ({
	...molduraNaTela(lerFiltrosDaEsteira(new URLSearchParams(url), AGORA), AGORA, lida.corretores),
	...quadroNaTela(lida, AGORA),
})

/** Task 130.1: a leitura e a URL viram as props da tela. */
describe('gerente/conectadas/EsteiraConectada · a leitura na tela', () => {
	it('leva os números, o total do mês e os cartões já escritos', () => {
		const tela = naTela()
		expect(tela).toMatchObject({ contratosNoMes: 8, meta: 15, parados: 1 })
		expect(tela.colunas.TRIAGEM).toMatchObject({ agora: 7, noMes: '148 leads no mês' })
		expect(tela.colunas.TRIAGEM.cartoes[0]?.situacao).toBe('Espera há 2 dias')
	})

	it('sem mês na URL, o corrente; o seletor não oferece mês no futuro', () => {
		const tela = naTela()
		expect(tela.mes).toEqual({ id: '2026-12', rotulo: 'dezembro de 2026' })
		expect(tela.meses[0]?.id).toBe('2026-12')
		expect(tela.meses).toHaveLength(12)
	})

	it('o mês e os filtros à vista são os da URL', () => {
		const tela = naTela(`mes=2026-11&corretor=${MARINA.id}&canal=SITE`)
		expect(tela.mes.rotulo).toBe('novembro de 2026')
		expect(tela.filtros.corretor).toEqual({
			escolhido: MARINA.id,
			opcoes: [{ id: MARINA.id, rotulo: 'Marina Souza' }],
		})
		expect(tela.filtros.canal.escolhido).toBe('SITE')
	})

	it.each([`corretor=${MARINA.id}`, 'canal=SITE', 'mes=2026-11'])('%s é filtro ativo', url =>
		expect(naTela(url).filtroAtivo).toBe(true),
	)
	it.each(['', 'mes=dezembro', 'mes=2027-01', 'mes=2026-12', 'canal=ORKUT', 'etapa=visita'])(
		'"%s" não é filtro ativo',
		url => expect(naTela(url).filtroAtivo).toBe(false),
	)
})

/** Task 130.2: o que o hook do envio lê da esteira. */
describe('gerente/conectadas/EsteiraConectada · os leads para enviar', () => {
	const ana = lida.colunas.TRIAGEM.cartoes[0] as EsteiraLida['colunas']['TRIAGEM']['cartoes'][number]
	const MARCOS = { id: 'm1', nome: 'Marcos Andrade', email: 'marcos@dwaprova.com.br' }
	const BIA = { id: 'b1', nome: 'Bia Costa', email: 'bia@dwaprova.com.br' }
	const comTres = (agora: number): EsteiraLida => ({
		...lida,
		paraEnviar: [MARCOS],
		voce: BIA,
		colunas: {
			...lida.colunas,
			TRIAGEM: {
				...lida.colunas.TRIAGEM,
				agora,
				cartoes: [
					{ ...ana, podeEnviar: true },
					{ ...ana, id: 'l2', nome: 'Cliente antigo', podeEnviar: false },
					// quem recusou o envio vem como `corretor` do cartão, e não é o responsável
					{
						...ana,
						id: 'l3',
						nome: 'Caio Reis',
						motivo: 'ENVIO_RECUSADO',
						corretor: MARINA,
						podeEnviar: true,
					},
				],
			},
			CORRETOR: { ...vazia, agora: 1, cartoes: [{ ...ana, id: 'l4', podeEnviar: true }] },
		},
	})
	const filtros = (url = '') => lerFiltrosDaEsteira(new URLSearchParams(url), AGORA)

	it('só os cartões da Triagem que podem, todos sem corretor', () => {
		expect(leadsParaEnviar(comTres(3), filtros())).toEqual({
			linhas: [
				{ id: 'l1', cliente: 'Ana Souza', corretor: null, corretorId: null, podeEnviar: true },
				{ id: 'l3', cliente: 'Caio Reis', corretor: null, corretorId: null, podeEnviar: true },
			],
			inteira: true,
			paraEnviar: [MARCOS],
			voce: BIA,
		})
	})

	it('a coluna cortada ou filtrada não é a fila inteira', () => {
		expect(leadsParaEnviar(comTres(7), filtros()).inteira).toBe(false)
		expect(leadsParaEnviar(comTres(3), filtros(`corretor=${MARINA.id}`)).inteira).toBe(false)
		expect(leadsParaEnviar(comTres(3), filtros('canal=SITE')).inteira).toBe(false)
		expect(leadsParaEnviar(comTres(3), filtros('mes=2026-11')).inteira).toBe(true)
	})

	it('o lead que está com a distribuição automática vem com o responsável e o envio de verdade, uma vez só', () => {
		const envio = {
			situacao: 'AGUARDANDO',
			corretor: 'Bruno Lima',
			expiraEm: new Date('2026-12-17T12:03:00-03:00'),
			distribuicao: { tentativa: 1, de: 3 },
		} as const
		const comADistribuicao = [
			{ id: 'l9', nome: 'Davi Luz', responsavel: MARINA, envio },
			{ id: 'l1', nome: 'Ana Souza', responsavel: null, envio },
		]
		const leads = leadsParaEnviar({ ...comTres(7), comADistribuicao }, filtros('canal=SITE'))
		expect(leads.linhas).toEqual([
			{ id: 'l3', cliente: 'Caio Reis', corretor: null, corretorId: null, podeEnviar: true },
			{
				id: 'l9',
				cliente: 'Davi Luz',
				corretor: 'Marina Souza',
				corretorId: MARINA.id,
				podeEnviar: true,
				envio,
			},
			{ id: 'l1', cliente: 'Ana Souza', corretor: null, corretorId: null, podeEnviar: true, envio },
		])
	})

	it('a API de antes não oferece envio', () => {
		expect(leadsParaEnviar(lida, filtros())).toMatchObject({ linhas: [], paraEnviar: [], voce: null })
		expect(naTela().colunas.TRIAGEM.cartoes[0]?.podeEnviar).toBe(false)
	})
})
