import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from './MockDocumentoRepository'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

const criar = (parcial: Partial<Parameters<typeof Documento.criar>[0]> = {}) =>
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
		...parcial,
	})

describe('DocumentoRepository · contrato', () => {
	let repo: MockDocumentoRepository

	beforeEach(() => {
		repo = new MockDocumentoRepository()
	})

	it('grava e devolve por id', async () => {
		const documento = criar()
		await repo.save(documento)

		expect((await repo.findById(documento.id.value))?.nomeArquivo).toBe('rg.pdf')
	})

	it('a leitura devolve cópia — mexer nela não muda o que está guardado', async () => {
		const documento = criar()
		documento.confirmarEnvio()
		await repo.save(documento)

		const lido = await repo.findById(documento.id.value)
		lido?.aprovar(CORRETOR)

		expect((await repo.findById(documento.id.value))?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('acha o vivo do tipo, e ignora o devolvido', async () => {
		const devolvido = criar()
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')
		await repo.save(devolvido)

		expect(await repo.findVivoDoTipo(CLIENTE, TipoDocumento.RG_CPF, NEGOCIACAO)).toBeNull()

		const vivo = criar({ tentativa: 2 })
		await repo.save(vivo)

		expect((await repo.findVivoDoTipo(CLIENTE, TipoDocumento.RG_CPF, NEGOCIACAO))?.id.value).toBe(
			vivo.id.value,
		)
	})

	it('a última tentativa é 0 quando nunca houve documento do tipo', async () => {
		expect(await repo.ultimaTentativa(CLIENTE, TipoDocumento.FGTS, NEGOCIACAO)).toBe(0)
	})

	it('a última tentativa conta os devolvidos — é o que o reenvio incrementa', async () => {
		const primeiro = criar()
		primeiro.confirmarEnvio()
		primeiro.devolver(CORRETOR, 'ilegível')
		await repo.save(primeiro)

		expect(await repo.ultimaTentativa(CLIENTE, TipoDocumento.RG_CPF, NEGOCIACAO)).toBe(1)
	})

	it('o documento do onboarding não se confunde com o da negociação', async () => {
		await repo.save(
			criar({ negociacaoId: null, tipo: TipoDocumento.CONTRACHEQUE, origem: OrigemDocumento.APP }),
		)

		expect(await repo.findVivoDoTipo(CLIENTE, TipoDocumento.CONTRACHEQUE, NEGOCIACAO)).toBeNull()
		expect(await repo.findVivoDoTipo(CLIENTE, TipoDocumento.CONTRACHEQUE, null)).not.toBeNull()
	})
})
