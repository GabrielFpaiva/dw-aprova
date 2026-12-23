import { describe, expect, it } from 'bun:test'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/leads' })
const { itensDoLeadNoLugar } = await import('./useLeadNoLugar')
type LeadNoLugarDaGerente = import('./useLeadNoLugar').LeadNoLugarDaGerente

const chamadas: string[] = []
const acoes = {
	contato: (l: LeadNoLugarDaGerente, proximo: string) => chamadas.push(`contato:${l.id}:${proximo}`),
	liberar: (l: LeadNoLugarDaGerente) => chamadas.push(`liberar:${l.id}`),
	avancar: (l: LeadNoLugarDaGerente) => chamadas.push(`avancar:${l.id}`),
	voltar: (l: LeadNoLugarDaGerente) => chamadas.push(`voltar:${l.id}`),
	encerrar: (l: LeadNoLugarDaGerente) => chamadas.push(`encerrar:${l.id}`),
}
const lead = (extra: Partial<LeadNoLugarDaGerente> = {}): LeadNoLugarDaGerente => ({
	id: 'l1',
	cliente: 'Ana',
	estado: 'CONTATO_PENDENTE',
	...extra,
})

describe('A02 · as ações de lead da gerente no lugar do corretor (21/12)', () => {
	it('oferece contato, liberar, avançar, voltar e o "Sem possibilidade" por último, em vermelho', () => {
		const itens = itensDoLeadNoLugar(
			lead({
				proximoContato: 'CONTATO_REALIZADO',
				podeLiberar: true,
				podeEncerrar: true,
				forcar: { avancar: ['CONTATO_REALIZADO', 'EM_AVALIACAO'], voltar: ['NOVO'] },
			}),
			acoes,
		)
		expect(itens.map(i => i.rotulo)).toEqual([
			'Marcar contato realizado',
			'Liberar continuação',
			'Avançar para…',
			'Voltar para…',
			'Sem possibilidade',
		])
		expect(itens.at(-1)?.perigo).toBe(true)
		chamadas.length = 0
		for (const item of itens) item.aoEscolher()
		expect(chamadas).toEqual([
			'contato:l1:CONTATO_REALIZADO',
			'liberar:l1',
			'avancar:l1',
			'voltar:l1',
			'encerrar:l1',
		])
	})

	it('só oferece o forçar com destino vindo da API', () => {
		const ids = (extra: Partial<LeadNoLugarDaGerente>) =>
			itensDoLeadNoLugar(lead(extra), acoes).map(i => i.id)
		expect(ids({ estado: 'NOVO', forcar: { avancar: ['CONTATO_PENDENTE'], voltar: [] } })).toEqual([
			'AVANCAR_PARA',
		])
		expect(ids({ estado: 'EM_AVALIACAO', forcar: { avancar: [], voltar: ['NOVO'] } })).toEqual([
			'VOLTAR_PARA',
		])
		expect(ids({ estado: 'RECUPERADO', forcar: { avancar: [], voltar: [] } })).toEqual([])
	})

	it('a API de antes, sem os campos, deixa a linha sem as ações', () => {
		expect(itensDoLeadNoLugar(lead(), acoes)).toEqual([])
	})
})
