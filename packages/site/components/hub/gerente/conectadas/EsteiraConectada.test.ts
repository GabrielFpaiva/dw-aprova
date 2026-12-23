import { describe, expect, it } from 'bun:test'
import { type EsteiraLida, lerFiltrosDaEsteira } from '@/lib/hub/esteira'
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
