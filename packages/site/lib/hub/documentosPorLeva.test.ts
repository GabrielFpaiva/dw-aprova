import { describe, expect, it } from 'bun:test'
import {
	achatarLevas,
	chaveDaLinha,
	foraDasVagasVisiveis,
	resumoDaB09,
	seloDoAcesso,
} from './documentosPorLeva'

const item = (tipo: string, situacao: string | null) => ({
	tipo,
	documento: situacao ? { situacao } : null,
})

describe('hub · B09 enquanto o desenho por leva não chega', () => {
	it('junta as duas levas e os de fora numa lista, e soma o contador das levas', () => {
		const saida = achatarLevas({
			levas: [
				{
					leva: 'PRIMEIRA',
					itens: [item('RG_CPF', 'APROVADO'), item('CONTRACHEQUE', null)],
					aprovados: 1,
					exigidos: 2,
				},
				{ leva: 'SEGUNDA', itens: [item('FGTS', 'APROVADO')], aprovados: 1, exigidos: 1 },
			],
			outros: [item('CARTEIRA_TRABALHO', 'AGUARDANDO_REVISAO')],
		})

		expect(saida.itens.map(i => i.tipo)).toEqual(['RG_CPF', 'CONTRACHEQUE', 'FGTS', 'CARTEIRA_TRABALHO'])
		expect(saida.aprovados).toBe(2)
		expect(saida.exigidos).toBe(3)
	})
})

describe('hub · a linha da B09 tem chave própria, não o tipo', () => {
	it('duas vagas de contracheque, uma com documento e outra vazia, têm chaves diferentes', () => {
		const itens = [
			{ tipo: 'CONTRACHEQUE', documento: { id: 'doc-1' } },
			{ tipo: 'CONTRACHEQUE', documento: null },
			{ tipo: 'CONTRACHEQUE', documento: null },
		]
		const chaves = itens.map(chaveDaLinha)
		expect(chaves).toEqual(['doc-1', 'CONTRACHEQUE-1', 'CONTRACHEQUE-2'])
		expect(new Set(chaves).size).toBe(3)
	})
})

/**
 * Anexo B, item 31: o card dizia "documentos completos · Documentação anexada" e a B09, "0 de 7
 * aprovados". As duas estavam certas, mas contavam coisas diferentes sem dizer: o resumo separa o
 * que falta para sinalizar (a primeira leva anexada) do que o correspondente já aprovou (as duas).
 */
describe('hub · o resumo da B09 separa o que falta anexar do que já foi aprovado', () => {
	const levas = (primeira: ReturnType<typeof item>[], segunda: ReturnType<typeof item>[] = []) => ({
		levas: [
			{ leva: 'PRIMEIRA', itens: primeira, aprovados: 0, exigidos: primeira.length },
			{ leva: 'SEGUNDA', itens: segunda, aprovados: 0, exigidos: segunda.length },
		],
		outros: [],
	})

	it('primeira leva anexada, nada aprovado ainda', () => {
		const dados = levas(
			[item('RG_CPF', 'AGUARDANDO_REVISAO'), item('COMPROVANTE_RESIDENCIA', 'AGUARDANDO_REVISAO')],
			[item('FGTS', null)],
		)
		expect(resumoDaB09(dados, 0, 3)).toBe('Primeira leva anexada · 0 de 3 aprovados pelo correspondente')
	})

	it('falta anexar: diz quantos da primeira leva', () => {
		const dados = levas([
			item('RG_CPF', 'APROVADO'),
			item('CONTRACHEQUE', 'ENVIANDO'),
			item('CONTRACHEQUE', 'DEVOLVIDO'),
			item('COMPROVANTE_RESIDENCIA', null),
		])
		expect(resumoDaB09(dados, 1, 4)).toBe(
			'Primeira leva: faltam 3 de 4 · 1 de 4 aprovados pelo correspondente',
		)
	})
})

/**
 * Anexo B, item 28: com negociação aberta, os documentos da negociação anterior viravam linhas
 * "Pendente" repetidas (a vaga vazia já pede o anexo) e punham o selo "já saíram do seu acesso".
 */
describe('hub · a B09 com negociação aberta e documentos da anterior', () => {
	const ATIVA = 'neg-ativa'
	const doc = (negociacaoId: string | null, extra: Record<string, unknown> = {}) => ({
		tipo: 'RG_CPF',
		documento: { situacao: 'APROVADO', negociacaoId },
		acesso: { alcanca: true } as { alcanca: boolean },
		acessoTerminaEm: null as Date | null,
		...extra,
	})

	it('os de fora das vagas que são de outra negociação saem da lista; os do onboarding e da ativa ficam', () => {
		const anterior = doc('neg-velha', { acesso: { alcanca: false } })
		const onboarding = doc(null)
		const daAtiva = doc(ATIVA)
		expect(foraDasVagasVisiveis([anterior, onboarding, daAtiva], ATIVA, ['RG_CPF'])).toEqual([
			onboarding,
			daAtiva,
		])
	})

	/**
	 * Review da #133: só sai o que a vaga vazia repete. A carteira de trabalho da negociação anterior
	 * não tem vaga no checklist desta, e sumia da B09 sem outra linha que a mostrasse.
	 */
	it('o de outra negociação sem vaga no checklist atual continua na lista', () => {
		const carteira = { ...doc('neg-velha'), tipo: 'CARTEIRA_TRABALHO' }
		const irpf = { ...doc('neg-velha'), tipo: 'IMPOSTO_RENDA' }
		const rg = doc('neg-velha')
		expect(foraDasVagasVisiveis([carteira, irpf, rg], ATIVA, ['RG_CPF', 'CONTRACHEQUE'])).toEqual([
			carteira,
			irpf,
		])
	})

	it('sem negociação ativa, nada sai', () => {
		const anterior = doc('neg-velha')
		expect(foraDasVagasVisiveis([anterior], null, ['RG_CPF'])).toEqual([anterior])
	})

	it('o selo olha só as vagas: documento sem acesso fora delas não diz que saiu do acesso', () => {
		expect(seloDoAcesso([doc(ATIVA)], ATIVA)).toBe('Acesso ativo enquanto a negociação estiver aberta')
	})

	it('sem negociação ativa, vaga sem acesso diz que saiu; senão, até quando vai', () => {
		expect(seloDoAcesso([doc('neg-velha', { acesso: { alcanca: false } })], null)).toBe(
			'Alguns documentos já saíram do seu acesso',
		)
		expect(
			seloDoAcesso([doc('neg-velha', { acessoTerminaEm: new Date('2026-10-25T15:00:00Z') })], null),
		).toBe('Acesso até 25/10')
	})
})
