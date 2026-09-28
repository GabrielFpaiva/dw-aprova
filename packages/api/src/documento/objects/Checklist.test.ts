import { describe, expect, it } from 'bun:test'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { foraDaChecklist, montarChecklist } from './Checklist'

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
		const itens = montarChecklist([um(TipoDocumento.RG_CPF), um(TipoDocumento.FGTS)], [])

		expect(itens).toHaveLength(2)
		expect(itens.every(i => i.documento === null)).toBe(true)
	})

	it('a ordem é a dos exigidos, não a de chegada dos documentos', () => {
		const itens = montarChecklist([um(TipoDocumento.RG_CPF), um(TipoDocumento.FGTS)], [])
		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF, TipoDocumento.FGTS])
	})

	it('a quantidade vira uma linha por vaga: dois contracheques, um chegou', () => {
		const chegou = doc(TipoDocumento.CONTRACHEQUE)
		const itens = montarChecklist([{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 }], [chegou])

		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.CONTRACHEQUE, TipoDocumento.CONTRACHEQUE])
		expect(itens.map(i => i.documento?.id.value ?? null)).toEqual([chegou.id.value, null])
	})

	it('documento de tipo fora dos exigidos não entra na checklist', () => {
		const itens = montarChecklist([um(TipoDocumento.RG_CPF)], [doc(TipoDocumento.CARTEIRA_TRABALHO)])
		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF])
	})

	it('preserva o documento mais recente quando há vivos do mesmo tipo', () => {
		const antigo = doc(TipoDocumento.RG_CPF)
		const recente = doc(TipoDocumento.RG_CPF)
		const [item] = montarChecklist([um(TipoDocumento.RG_CPF)], [recente, antigo])
		expect(item?.documento?.id.value).toBe(recente.id.value)
	})

	it('o devolvido não ocupa a vaga do tipo — o item fica aguardando de novo', () => {
		const devolvido = doc(TipoDocumento.RG_CPF)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')

		const [item] = montarChecklist([um(TipoDocumento.RG_CPF)], [devolvido])
		expect(item?.documento).toBeNull()
	})
})

describe('foraDaChecklist', () => {
	/**
	 * A regra pode mudar para o cliente (a renda trocou de formal para informal) ou encolher. O
	 * documento que já existe não pode sumir: o arquivo está no storage e alguém o anexou.
	 */
	it('traz cada documento vivo de tipo que a regra não pede, sem juntar por tipo', () => {
		const a = doc(TipoDocumento.CONTRACHEQUE)
		const b = doc(TipoDocumento.CONTRACHEQUE)
		const rg = doc(TipoDocumento.RG_CPF)

		const itens = foraDaChecklist([um(TipoDocumento.RG_CPF)], [a, rg, b])

		expect(itens.map(i => i.documento?.id.value)).toEqual([a.id.value, b.id.value])
	})

	it('o devolvido fora da regra não aparece', () => {
		const devolvido = doc(TipoDocumento.CARTEIRA_TRABALHO)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')
		expect(foraDaChecklist([], [devolvido])).toEqual([])
	})
})
