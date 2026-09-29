import { describe, expect, it } from 'bun:test'
import { destinoDaSimulacao, processosParaSimular } from './novaSimulacao'

const processo = (id: string, cliente: string, etapa: string) => ({
	id,
	cliente,
	unidade: `Reserva do Vale · T1 · ${id}`,
	etapa,
})

describe('hub · nova simulação pela lista (C01, A03, A07)', () => {
	it('só oferece processo que aceita simulação: documentos recebidos ou em simulação', () => {
		const opcoes = processosParaSimular([
			processo('1', 'Ana', 'DOCUMENTOS_RECEBIDOS'),
			processo('2', 'Bruno', 'SIMULACAO'),
			processo('3', 'Carla', 'AGUARDANDO_ASSINATURA'),
			processo('4', 'Davi', 'EM_ANALISE'),
			processo('5', 'Eva', 'INCONFORME'),
			processo('6', 'Fábio', 'AGUARDANDO_TROCA'),
		])
		expect(opcoes.map(o => o.valor)).toEqual(['1', '2'])
	})
	it('o rótulo diz de quem e de qual unidade', () =>
		expect(processosParaSimular([processo('1', 'Ana', 'SIMULACAO')])).toEqual([
			{ valor: '1', rotulo: 'Ana · Reserva do Vale · T1 · 1' },
		]))
	it('em ordem de nome, como a pessoa procura', () =>
		expect(
			processosParaSimular([
				processo('1', 'Úrsula', 'SIMULACAO'),
				processo('2', 'Ágata', 'SIMULACAO'),
				processo('3', 'bruno', 'SIMULACAO'),
			]).map(o => o.valor),
		).toEqual(['2', '3', '1']))
	it('sem nenhum, a lista vem vazia', () =>
		expect(processosParaSimular([processo('1', 'Ana', 'EM_ANALISE')])).toEqual([]))
	it('abre a C04 do processo escolhido', () =>
		expect(destinoDaSimulacao('abc')).toBe('/dwhub/financiamentos/abc/simulacao'))
})
