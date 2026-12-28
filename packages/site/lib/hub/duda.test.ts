import { describe, expect, it } from 'bun:test'
import {
	barrasDosDesfechos,
	caminhoDaDuda,
	type DudaLida,
	lerMesDaDuda,
	marcasDoEixo,
	parteQueVirouLead,
	tempoDeResposta,
} from './duda'

const AGORA = new Date('2026-12-16T12:00:00-03:00')

describe('hub · aba Duda, o que a tela deriva', () => {
	it('o tempo da primeira resposta', () => {
		expect([null, 0, 41, 59, 60, 150, 3599, 3600, 4800].map(tempoDeResposta)).toEqual([
			'—',
			'0 s',
			'41 s',
			'59 s',
			'1 min',
			'3 min',
			'1 h',
			'1 h',
			'1 h 20 min',
		])
	})

	it('as marcas do eixo cobrem a maior hora com números inteiros', () => {
		const topo = (maior: number) => marcasDoEixo([0, maior])
		expect(topo(0)).toEqual([3, 2, 1, 0])
		expect(topo(3)).toEqual([3, 2, 1, 0])
		expect(topo(11)).toEqual([12, 8, 4, 0])
		expect(topo(16)).toEqual([30, 20, 10, 0])
		for (const maior of [1, 7, 13, 31, 99, 151, 1234]) expect(topo(maior)[0]).toBeGreaterThanOrEqual(maior)
	})

	it('mês sem conversa não divide por zero', () => {
		const vazio = {
			VIROU_LEAD: 0,
			SO_OLHANDO: 0,
			SEM_INTERESSE: 0,
			COM_A_EQUIPE: 0,
			CONVERSANDO: 0,
			PAROU_DE_RESPONDER: 0,
		}
		expect(barrasDosDesfechos(vazio).map(b => b.largura)).toEqual([0, 0, 0, 0, 0, 0])
		expect(parteQueVirouLead({ viraramLead: 0, conversas: 0 } as DudaLida)).toBe('0% das conversas')
		expect(parteQueVirouLead({ viraramLead: 58, conversas: 142 } as DudaLida)).toBe('41% das conversas')
	})

	it('o mês da URL só vale se já passou', () => {
		const ler = (mes: string) => lerMesDaDuda(new URLSearchParams({ mes }), AGORA)
		expect(['2026-11', '2026-12', '2027-01', '2026-13', 'x'].map(ler)).toEqual([
			'2026-11',
			null,
			null,
			null,
			null,
		])
		expect([caminhoDaDuda(null), caminhoDaDuda('2026-11')]).toEqual([
			'/hub/gerente/duda',
			'/hub/gerente/duda?mes=2026-11',
		])
	})
})
