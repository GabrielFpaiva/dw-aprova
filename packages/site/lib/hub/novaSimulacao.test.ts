import { describe, expect, it } from 'bun:test'
import {
	ABAS_QUE_ACEITAM_SIMULACAO,
	caminhoDaFila,
	destinoDaSimulacao,
	type FilaDaAba,
	processosParaSimular,
} from './novaSimulacao'

const processo = (id: string, cliente: string, etapa: string) => ({
	id,
	cliente,
	unidade: `Reserva do Vale · T1 · ${id}`,
	etapa,
})

const aba = (
	nome: FilaDaAba['aba'],
	processos: FilaDaAba['processos'],
	total = processos.length,
): FilaDaAba => ({ aba: nome, contagem: { [nome]: total }, processos })

describe('hub · nova simulação pela lista (C01, A03, A07)', () => {
	it('lê as abas da fila das etapas que oferecem CADASTRAR_SIMULACAO na C02', () => {
		expect([...ABAS_QUE_ACEITAM_SIMULACAO]).toEqual(['DOCUMENTOS', 'SIMULACAO'])
		expect(caminhoDaFila('DOCUMENTOS')).toBe('/hub/admin/financiamentos?etapa=DOCUMENTOS')
	})
	it('oferece todo processo das duas abas', () => {
		const { opcoes } = processosParaSimular([
			aba('DOCUMENTOS', [processo('1', 'Ana', 'DOCUMENTOS_RECEBIDOS')]),
			aba('SIMULACAO', [processo('2', 'Bruno', 'SIMULACAO')]),
		])
		expect(opcoes.map(o => o.valor)).toEqual(['1', '2'])
	})
	/**
	 * A fila mostra `AGUARDANDO_TROCA` no lugar da etapa quando há troca de unidade pendente, mas a aba
	 * filtra pela etapa do processo: a C02 oferece a simulação (`ACOES_DA_ETAPA`) e a API a registra.
	 * A troca nem se aprova com o processo vivo.
	 */
	it('processo com troca de unidade pendente continua na escolha: a C02 e a API aceitam a simulação', () => {
		const { opcoes } = processosParaSimular([
			aba('DOCUMENTOS', [processo('1', 'Ana', 'AGUARDANDO_TROCA')]),
			aba('SIMULACAO', [processo('2', 'Bruno', 'AGUARDANDO_TROCA')]),
		])
		expect(opcoes.map(o => o.valor)).toEqual(['1', '2'])
	})
	it('o rótulo diz de quem e de qual unidade', () =>
		expect(processosParaSimular([aba('SIMULACAO', [processo('1', 'Ana', 'SIMULACAO')])]).opcoes).toEqual([
			{ valor: '1', rotulo: 'Ana · Reserva do Vale · T1 · 1' },
		]))
	it('em ordem de nome, como a pessoa procura', () =>
		expect(
			processosParaSimular([
				aba('SIMULACAO', [
					processo('1', 'Úrsula', 'SIMULACAO'),
					processo('2', 'Ágata', 'SIMULACAO'),
					processo('3', 'bruno', 'SIMULACAO'),
				]),
			]).opcoes.map(o => o.valor),
		).toEqual(['2', '3', '1']))
	it('sem nenhum, a lista vem vazia', () =>
		expect(processosParaSimular([aba('DOCUMENTOS', []), aba('SIMULACAO', [])])).toEqual({
			opcoes: [],
			deFora: 0,
		}))
	/** A fila traz até 50 linhas por aba (`limit 50`), e a contagem da aba diz quantos há. */
	it('conta os processos que o limite de linhas da fila deixou de fora, para o diálogo avisar', () => {
		const cinquenta = Array.from({ length: 50 }, (_, i) =>
			processo(`d${i}`, `Cliente ${i}`, 'DOCUMENTOS_RECEBIDOS'),
		)
		const { opcoes, deFora } = processosParaSimular([
			aba('DOCUMENTOS', cinquenta, 53),
			aba('SIMULACAO', [processo('s', 'Bruno', 'SIMULACAO')]),
		])
		expect(opcoes).toHaveLength(51)
		expect(deFora).toBe(3)
	})
	it('abre a C04 do processo escolhido', () =>
		expect(destinoDaSimulacao('abc')).toBe('/dwhub/financiamentos/abc/simulacao'))
})
