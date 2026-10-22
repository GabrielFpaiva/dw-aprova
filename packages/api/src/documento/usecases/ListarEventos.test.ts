import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { AcaoDocumento, FinalidadeDownload, TipoDocumento } from '@documento/enums'
import {
	MockAcessoDocumentoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
} from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ConfirmarAnexo, IniciarAnexo, ObterDocumento } from './index'
import { ListarEventos } from './ListarEventos'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const ADMIN = '2d8c6a41-9e3f-4b57-8a12-6c4d1e7f9b30'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN, email: 'gerente@dw.com', papel: Papel.GERENTE } }

describe('ListarEventos — a auditoria da C07', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let eventos: MockEventoDocumentoRepository
	let storage: MockDocumentoStorage
	let acessos: MockAcessoDocumentoRepository
	let documentoId: string

	beforeEach(async () => {
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		eventos = new MockEventoDocumentoRepository()
		storage = new MockDocumentoStorage()
		acessos = new MockAcessoDocumentoRepository()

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
			correspondenteId: CORRESPONDENTE,
		})
		await negociacoes.save(negociacao)

		const { documentoId: id } = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{
				negociacaoId: negociacao.id.value,
				tipo: TipoDocumento.RG_CPF,
				nomeArquivo: 'rg.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1_000,
			},
			corretor,
		)
		storage.enviados.set(`documento/${id}`, { bytes: new Uint8Array(1000), contentType: 'application/pdf' })
		await new ConfirmarAnexo(
			documentos,
			negociacoes,
			clientes,
			storage,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id }, corretor)
		documentoId = id
	})

	const listar = (id = documentoId, ctx = gerente) =>
		new ListarEventos(
			documentos,
			negociacoes,
			clientes,
			eventos,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id }, ctx)

	it('lista abertura e download, com a finalidade declarada visível', async () => {
		await new ObterDocumento(
			documentos,
			negociacoes,
			clientes,
			eventos,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id: documentoId }, correspondente)
		await eventos.registrar({
			documentoId,
			usuarioId: CORRESPONDENTE,
			acao: AcaoDocumento.DOWNLOAD,
			finalidade: FinalidadeDownload.ENVIAR_CAIXA,
			descricao: null,
		})

		const { eventos: lista } = await listar()

		expect(lista).toHaveLength(2)
		expect(lista.find(e => e.acao === AcaoDocumento.ABERTURA)?.finalidade).toBeNull()
		expect(lista.find(e => e.acao === AcaoDocumento.DOWNLOAD)?.finalidade).toBe(
			FinalidadeDownload.ENVIAR_CAIXA,
		)
	})

	it('documento inexistente responde DOCUMENTO_NAO_ENCONTRADO', async () => {
		const { error } = await tryCatchAsync(() => listar(randomUUID()))

		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	it('só o Gerente acessa — corretor é recusado', async () => {
		const { error } = await tryCatchAsync(() => listar(documentoId, corretor))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})
