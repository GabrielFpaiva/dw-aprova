import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ConfirmarAnexo, IniciarAnexo } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const intruso = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }

const entrada = (tipo = TipoDocumento.COMPROVANTE_RESIDENCIA) => ({
	tipo,
	nomeArquivo: 'comprovante de residência (março).pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1_400_000,
})

describe('anexo de documento', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let storage: MockDocumentoStorage
	let negociacaoId: string

	beforeEach(async () => {
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		storage = new MockDocumentoStorage()

		/** `restore`, e não `create`, porque o cliente precisa nascer com o id fixo `CLIENTE`. */
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: CORRETOR,
			}),
		)

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	const iniciar = (ctx = corretor, tipo?: TipoDocumento) =>
		new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(tipo) },
			ctx,
		)

	const confirmar = (id: string, ctx = corretor) =>
		new ConfirmarAnexo(documentos, negociacoes, clientes, storage).execute({ id }, ctx)

	it('devolve a URL de envio e deixa o documento ENVIANDO', async () => {
		const { documentoId, uploadUrl } = await iniciar()

		expect(uploadUrl).toContain('/upload/')
		expect((await documentos.findById(documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	/** A chave é o id, não o nome: `março.pdf` volta como `InvalidKey` do Supabase. */
	it('assina pela chave do documento, não pelo nome do arquivo', async () => {
		const { documentoId, uploadUrl } = await iniciar()

		expect(uploadUrl).toContain(`documento/${documentoId}`)
		expect(uploadUrl).not.toContain('março')
	})

	it('confirmar abre para revisão', async () => {
		const { documentoId } = await iniciar()
		const { situacao } = await confirmar(documentoId)

		expect(situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('confirmar sem o arquivo no storage responde DOCUMENTO_NAO_ENVIADO', async () => {
		const { documentoId } = await iniciar()
		const documento = await documentos.findById(documentoId)
		storage.enviados.delete(documento?.chave ?? '')

		const { error } = await tryCatchAsync(() => confirmar(documentoId))
		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENVIADO')
	})

	it('corretor de outra negociação não anexa', async () => {
		const { error } = await tryCatchAsync(() => iniciar(intruso))
		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	it('recusa tipo fora do checklist do processo', async () => {
		const { error } = await tryCatchAsync(() => iniciar(corretor, TipoDocumento.CONTRACHEQUE))
		expect((error as BaseError).code).toBe('TIPO_NAO_EXIGIDO')
	})

	it('o reenvio depois da devolução nasce na tentativa 2', async () => {
		const { documentoId } = await iniciar()
		await confirmar(documentoId)
		const primeiro = await documentos.findById(documentoId)
		primeiro?.devolver(CORRETOR, 'ilegível')
		if (primeiro) await documentos.save(primeiro)

		const { documentoId: segundo } = await iniciar()
		expect((await documentos.findById(segundo))?.tentativa).toBe(2)
	})
})
