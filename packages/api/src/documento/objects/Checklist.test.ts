import { describe, expect, it } from 'bun:test'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { foraDasVagas, montarChecklist } from './Checklist'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

const um = (tipo: TipoDocumento) => ({ tipo, quantidade: 1 })

function doc(tipo: TipoDocumento) {
	return Documento.criar({
		clienteId: CLIENTE,
		negociacaoId: NEGOCIACAO,
		tipo,
		origem: OrigemDocumento.WHATSAPP,
		nomeArquivo: 'arquivo.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1000,
		anexadoPor: CORRETOR,
		tentativa: 1,
	})
}

describe('montarChecklist', () => {
	/**
	 * "Aguardando envio do cliente" é a AUSÊNCIA de linha, não um estado. Se algum dia alguém
	 * criar documento placeholder no início da negociação, este teste é o que explica por que
	 * não.
	 */
	it('tipo exigido sem documento vira item com documento nulo', () => {
		const itens = montarChecklist([um(TipoDocumento.RG_CPF), um(TipoDocumento.FGTS)], [], null)

		expect(itens).toHaveLength(2)
		expect(itens.every(i => i.documento === null)).toBe(true)
	})

	it('a ordem é a dos exigidos, não a de chegada dos documentos', () => {
		const itens = montarChecklist([um(TipoDocumento.RG_CPF), um(TipoDocumento.FGTS)], [], null)
		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF, TipoDocumento.FGTS])
	})

	it('a quantidade vira uma linha por vaga: dois contracheques, um chegou', () => {
		const chegou = doc(TipoDocumento.CONTRACHEQUE)
		const itens = montarChecklist([{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 }], [chegou], null)

		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.CONTRACHEQUE, TipoDocumento.CONTRACHEQUE])
		expect(itens.map(i => i.documento?.id.value ?? null)).toEqual([chegou.id.value, null])
	})

	it('documento de tipo fora dos exigidos não entra na checklist', () => {
		const itens = montarChecklist([um(TipoDocumento.RG_CPF)], [doc(TipoDocumento.CARTEIRA_TRABALHO)], null)
		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF])
	})

	it('preserva o documento mais recente quando há vivos do mesmo tipo', () => {
		const antigo = doc(TipoDocumento.RG_CPF)
		const recente = doc(TipoDocumento.RG_CPF)
		const [item] = montarChecklist([um(TipoDocumento.RG_CPF)], [recente, antigo], null)
		expect(item?.documento?.id.value).toBe(recente.id.value)
	})

	it('o devolvido já corrigido não ocupa a vaga do tipo — o item fica aguardando de novo', () => {
		const devolvido = doc(TipoDocumento.RG_CPF)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')

		const [item] = montarChecklist([um(TipoDocumento.RG_CPF)], [devolvido], null)
		expect(item?.documento).toBeNull()
	})

	/** Anexo B, item 4: sem ele, a vaga dizia "aguardando envio do cliente" e o motivo sumia. */
	it('a devolução em aberto ocupa a vaga vazia, com o motivo', () => {
		const devolvido = doc(TipoDocumento.RG_CPF)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')

		const [item] = montarChecklist(
			[um(TipoDocumento.RG_CPF)],
			[devolvido],
			null,
			new Set([devolvido.id.value]),
		)
		expect(item?.documento?.id.value).toBe(devolvido.id.value)
		expect(item?.documento?.motivoDevolucao).toBe('ilegível')
	})

	it('o vivo ocupa a vaga antes da devolução em aberto: dois contracheques, um chegou e outro foi devolvido', () => {
		const chegou = doc(TipoDocumento.CONTRACHEQUE)
		const devolvido = doc(TipoDocumento.CONTRACHEQUE)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'mês errado')

		const itens = montarChecklist(
			[{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 }],
			[devolvido, chegou],
			null,
			new Set([devolvido.id.value]),
		)
		expect(itens.map(i => i.documento?.id.value ?? null)).toEqual([chegou.id.value, devolvido.id.value])
	})

	it('a devolução em aberto de outra negociação não ocupa a vaga da ativa', () => {
		const devolvido = doc(TipoDocumento.RG_CPF)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')

		const [item] = montarChecklist(
			[um(TipoDocumento.RG_CPF)],
			[devolvido],
			'5c8e2a41-7d3b-4f69-8a10-2e6d9b4c1f73',
			new Set([devolvido.id.value]),
		)
		expect(item?.documento).toBeNull()
	})
})

describe('montarChecklist · o recorte da negociação ativa', () => {
	it('com negociação ativa, documento de outra negociação não ocupa a vaga; o do onboarding ocupa', () => {
		const deOutra = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: '5c8e2a41-7d3b-4f69-8a10-2e6d9b4c1f73',
			tipo: TipoDocumento.RG_CPF,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: CORRETOR,
			tentativa: 1,
		})
		const doOnboarding = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: null,
			tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
			origem: OrigemDocumento.APP,
			nomeArquivo: 'conta.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: null,
			tentativa: 1,
		})

		const itens = montarChecklist(
			[um(TipoDocumento.RG_CPF), um(TipoDocumento.COMPROVANTE_RESIDENCIA)],
			[deOutra, doOnboarding],
			NEGOCIACAO,
		)

		expect(itens.map(i => i.documento?.id.value ?? null)).toEqual([null, doOnboarding.id.value])
	})
})

describe('foraDasVagas', () => {
	/**
	 * A regra pode mudar para o cliente (a renda trocou de formal para informal), o cliente pode ter
	 * mais do que as vagas pedem, ou documento de negociação anterior. O que existe não pode sumir:
	 * o arquivo está no storage e alguém o anexou.
	 */
	it('traz cada documento vivo que não ocupou vaga, sem juntar por tipo', () => {
		const a = doc(TipoDocumento.CONTRACHEQUE)
		const b = doc(TipoDocumento.CONTRACHEQUE)
		const rg = doc(TipoDocumento.RG_CPF)
		const vagas = montarChecklist([um(TipoDocumento.RG_CPF)], [a, rg, b], null)

		expect(foraDasVagas(vagas, [a, rg, b]).map(i => i.documento?.id.value)).toEqual([a.id.value, b.id.value])
	})

	it('o excedente de um tipo pedido vai para fora', () => {
		const [um1, um2] = [doc(TipoDocumento.RG_CPF), doc(TipoDocumento.RG_CPF)]
		const vagas = montarChecklist([um(TipoDocumento.RG_CPF)], [um1, um2], null)
		expect(foraDasVagas(vagas, [um1, um2]).map(i => i.documento?.id.value)).toEqual([um2.id.value])
	})

	it('o devolvido não aparece', () => {
		const devolvido = doc(TipoDocumento.CARTEIRA_TRABALHO)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')
		expect(foraDasVagas([], [devolvido])).toEqual([])
	})
})
