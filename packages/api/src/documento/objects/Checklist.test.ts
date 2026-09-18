import { describe, expect, it } from 'bun:test'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { montarChecklist } from './Checklist'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

describe('montarChecklist', () => {
	/**
	 * "Aguardando envio do cliente" é a AUSÊNCIA de linha, não um estado. Se algum dia alguém
	 * criar documento placeholder no início da negociação, este teste é o que explica por que
	 * não.
	 */
	it('tipo exigido sem documento vira item com documento nulo', () => {
		const itens = montarChecklist([TipoDocumento.RG_CPF, TipoDocumento.FGTS], [])

		expect(itens).toHaveLength(2)
		expect(itens.every(i => i.documento === null)).toBe(true)
	})

	it('a ordem é a dos exigidos, não a de chegada dos documentos', () => {
		const itens = montarChecklist([TipoDocumento.RG_CPF, TipoDocumento.FGTS], [])
		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF, TipoDocumento.FGTS])
	})

	/**
	 * A lista de exigidos pode encolher — os três tipos supostos podem cair quando a DW
	 * confirmar. Documento que já existe não pode sumir da tela por causa disso: o arquivo
	 * está no storage e alguém o anexou.
	 */
	it('documento de tipo fora dos exigidos aparece no fim, não some', () => {
		const contracheque = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: NEGOCIACAO,
			tipo: TipoDocumento.CONTRACHEQUE,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'contracheque.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: CORRETOR,
			tentativa: 1,
		})

		const itens = montarChecklist([TipoDocumento.RG_CPF], [contracheque])

		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF, TipoDocumento.CONTRACHEQUE])
		expect(itens[1]?.documento?.id.value).toBe(contracheque.id.value)
	})

	it('preserva o documento mais recente quando há vivos do mesmo tipo', () => {
		const criar = () =>
			Documento.criar({
				clienteId: CLIENTE,
				negociacaoId: NEGOCIACAO,
				tipo: TipoDocumento.RG_CPF,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: 'rg.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1000,
				anexadoPor: CORRETOR,
				tentativa: 1,
			})
		const antigo = criar()
		const recente = criar()
		const [item] = montarChecklist([TipoDocumento.RG_CPF], [recente, antigo])
		expect(item?.documento?.id.value).toBe(recente.id.value)
	})

	it('o devolvido não ocupa a vaga do tipo — o item fica aguardando de novo', () => {
		const devolvido = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: NEGOCIACAO,
			tipo: TipoDocumento.RG_CPF,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: CORRETOR,
			tentativa: 1,
		})
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')

		const [item] = montarChecklist([TipoDocumento.RG_CPF], [devolvido])
		expect(item?.documento).toBeNull()
	})
})
