import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { MockAcessoDocumentoRepository, MockDocumentoRepository } from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, truncar } from '@test/support'
import { AprovarDocumento, ConfirmarAnexo, DevolverDocumento, IniciarAnexo } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
const OUTRO_CORRESPONDENTE = '8f2d5a91-7c3b-4e6a-9d18-4b7c2e5f9a63'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const outroCorrespondente = {
	usuario: { id: OUTRO_CORRESPONDENTE, email: 'outro@dw.com', papel: Papel.CORRESPONDENTE },
}

const entrada = (tipo = TipoDocumento.COMPROVANTE_RESIDENCIA) => ({
	tipo,
	nomeArquivo: 'comprovante de residência (março).pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1_400_000,
})

describe('revisão de documento', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let storage: MockDocumentoStorage
	let acessos: MockAcessoDocumentoRepository
	let negociacaoId: string
	let documentoId: string
	let enviandoId: string

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		storage = new MockDocumentoStorage()
		acessos = new MockAcessoDocumentoRepository()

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
			correspondenteId: CORRESPONDENTE,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value

		/** Documento em `AGUARDANDO_REVISAO` — o que os casos de aprovar/devolver revisam. */
		const iniciado = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(TipoDocumento.COMPROVANTE_RESIDENCIA) },
			corretor,
		)
		documentoId = iniciado.documentoId
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'application/pdf',
		})
		await new ConfirmarAnexo(documentos, negociacoes, clientes, storage, acessos).execute(
			{ id: documentoId },
			corretor,
		)

		/** Um segundo documento, de outro tipo, que fica preso em `ENVIANDO` — sem `ConfirmarAnexo`. */
		const outro = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(TipoDocumento.RG_CPF) },
			corretor,
		)
		enviandoId = outro.documentoId
	})

	const aprovar = (ctx = correspondente) =>
		new AprovarDocumento(documentos, negociacoes, clientes, acessos).execute({ id: documentoId }, ctx)

	const aprovarOId = (id: string, ctx = correspondente) =>
		new AprovarDocumento(documentos, negociacoes, clientes, acessos).execute({ id }, ctx)

	const devolver = (motivo: string, ctx = correspondente) =>
		new DevolverDocumento(documentos, negociacoes, clientes, acessos).execute(
			{ id: documentoId, motivo },
			ctx,
		)

	it('o correspondente aprova e fica registrado quem revisou', async () => {
		const { situacao } = await aprovar()
		expect(situacao).toBe(SituacaoDocumento.APROVADO)
		expect((await documentos.findById(documentoId))?.revisadoPor?.value).toBe(CORRESPONDENTE)
		expect((await eventosDe('aprovar_documento'))[0]).toMatchObject({
			entidadeId: documentoId,
			autorId: CORRESPONDENTE,
		})
	})

	it('devolver sem motivo é recusado — a B09 precisa dizer o que pedir ao cliente', async () => {
		const { error } = await tryCatchAsync(() => devolver('   '))
		expect((error as BaseError).code).toBe('MOTIVO_DE_DEVOLUCAO_OBRIGATORIO')
	})

	it('devolver guarda o motivo, que é o que vira tarefa para o corretor', async () => {
		const { motivo } = await devolver('Documento ilegível na parte do endereço.')
		expect(motivo).toBe('Documento ilegível na parte do endereço.')
		expect((await eventosDe('devolver_documento'))[0]?.dados).toMatchObject({
			motivo: 'Documento ilegível na parte do endereço.',
		})
	})

	it('correspondente de outra negociação não revisa', async () => {
		const { error } = await tryCatchAsync(() => aprovar(outroCorrespondente))
		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	it('não se aprova o que ainda está ENVIANDO', async () => {
		// documento recém-criado, sem ConfirmarAnexo
		const { error } = await tryCatchAsync(() => aprovarOId(enviandoId))
		expect((error as BaseError).code).toBe('TRANSICAO_DE_DOCUMENTO_INVALIDA')
	})

	/** Revisão de documento é do correspondente (spec do Hub sem admin, "Documento"). */
	it('o Gerente não aprova nem devolve', async () => {
		const gerente = {
			usuario: { id: '2d7c9e14-3b5a-4f8e-9a61-7c2b4d6e8f10', email: 'gerente@dw.com', papel: Papel.GERENTE },
		}
		expect(((await tryCatchAsync(() => aprovar(gerente))).error as BaseError).code).toBe('NAO_AUTORIZADO')
		expect(((await tryCatchAsync(() => devolver('ilegível', gerente))).error as BaseError).code).toBe(
			'NAO_AUTORIZADO',
		)
	})

	it('o corretor não revisa o próprio anexo', async () => {
		const { error } = await tryCatchAsync(() => aprovar(corretor))
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})
