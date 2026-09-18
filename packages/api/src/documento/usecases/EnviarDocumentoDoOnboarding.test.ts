import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { Jornada } from '@jornada/entities'
import { TipoRenda } from '@jornada/enums'
import { MockJornadaRepository } from '@jornada/repositories'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { EnviarDocumentoDoOnboarding } from './EnviarDocumentoDoOnboarding'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

const entrada = () => ({
	nomeArquivo: 'contracheque-agosto.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 800_000,
})

/** Simula o `documentos.save` quebrando no meio do caminho — ver o teste de atomicidade abaixo. */
class DocumentoRepositoryQuebrado extends MockDocumentoRepository {
	override async save(): Promise<void> {
		throw new Error('falha simulada de gravação')
	}
}

describe('envio de documento do onboarding', () => {
	let documentos: MockDocumentoRepository
	let jornadas: MockJornadaRepository
	let storage: MockDocumentoStorage

	beforeEach(() => {
		documentos = new MockDocumentoRepository()
		jornadas = new MockJornadaRepository()
		storage = new MockDocumentoStorage()
	})

	/**
	 * Percorre a máquina de estados até onde a renda já foi escolhida — o mesmo caminho de
	 * `ateIdentidadeConfirmada` em `Jornada.test.ts`. `tipoRenda: null` para o caso da
	 * jornada ainda em `PODE_CONTINUAR`, sem renda escolhida.
	 */
	const semear = async (tipoRenda: TipoRenda | null) => {
		const jornada = Jornada.create({ clienteId: CLIENTE })
		jornada.serasaLiberou()

		if (tipoRenda !== null) {
			jornada.documentoEnviado()
			jornada.faceConfirmada()
			jornada.escolherTipoRenda(tipoRenda)
		}

		await jornadas.save(jornada)
	}

	const enviar = (repositorioDeDocumentos: MockDocumentoRepository = documentos) =>
		new EnviarDocumentoDoOnboarding(repositorioDeDocumentos, jornadas, storage).execute(entrada(), {
			clienteId: CLIENTE,
		})

	it('o tipo sai da renda escolhida na jornada, não do corpo da requisição', async () => {
		await semear(TipoRenda.CLT)

		const { documentoId } = await enviar()

		expect((await documentos.findById(documentoId))?.tipo).toBe(TipoDocumento.CONTRACHEQUE)
	})

	it('o autônomo manda extrato', async () => {
		await semear(TipoRenda.AUTONOMO)

		const { documentoId } = await enviar()

		expect((await documentos.findById(documentoId))?.tipo).toBe(TipoDocumento.EXTRATO_BANCARIO)
	})

	/** Este é o contador que nunca foi alimentado. Antes desta task, `ObterJornada` devolvia 0 para sempre. */
	it('incrementa o contador da jornada', async () => {
		await semear(TipoRenda.CLT)

		await enviar()

		expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(1)
	})

	/**
	 * Quatro do MESMO tipo, sem negociação. É o que o índice único parcial deixa passar de
	 * propósito — a prova contra o Postgres de verdade está em
	 * `EnviarDocumentoDoOnboarding.integracao.test.ts`.
	 */
	it('aceita os quatro documentos que o onboarding exige', async () => {
		await semear(TipoRenda.CLT)

		for (let i = 0; i < 4; i++) await enviar()

		expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(4)
		expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(4)
	})

	it('o cliente não envia no nome de outro — o id sai do ctx', async () => {
		await semear(TipoRenda.CLT)

		const { documentoId } = await enviar()

		expect((await documentos.findById(documentoId))?.clienteId.value).toBe(CLIENTE)
	})

	it('sem tipo de renda escolhido, recusa', async () => {
		await semear(null)

		const { error } = await tryCatchAsync(() => enviar())

		expect((error as BaseError).code).toBe('TIPO_RENDA_NAO_ESCOLHIDO')
	})

	it('o documento e o contador sobem juntos ou não sobem', async () => {
		await semear(TipoRenda.CLT)
		const quebrado = new DocumentoRepositoryQuebrado()

		await tryCatchAsync(() => enviar(quebrado))

		expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(0)
	})
})
