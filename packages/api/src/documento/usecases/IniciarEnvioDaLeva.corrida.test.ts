import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { db } from '@shared/db/drizzle'
import { cliente, documento } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage } from '@shared/storage'
import {
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { and, eq } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { IniciarEnvioDaLeva } from './IniciarEnvioDaLeva'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const ARQUIVO = { nomeArquivo: 'extrato.pdf', contentType: 'application/pdf', tamanhoBytes: 120_000 }

/**
 * O Mock não arbitra corrida; quem arbitra é a trava da negociação (e, nos tipos de uma vaga, o índice único do
 * Postgres). O contracheque está fora do índice: só a trava impede dois envios de ocuparem a mesma vaga.
 */
describe('IniciarEnvioDaLeva · corrida', () => {
	let testBed: TestBed
	let usecase: IniciarEnvioDaLeva
	let negociacaoId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [DOCUMENTO_REGISTRY, NEGOCIACAO_REGISTRY, CLIENTE_REGISTRY, SHARED_REGISTRY],
			tables: TABELAS,
		})
		testBed.container.register(DocumentoStorage as unknown as InjectionToken<DocumentoStorage>, {
			useValue: new MockDocumentoStorage(),
		})
		usecase = testBed.resolve(IniciarEnvioDaLeva)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		await semearCliente()
		await semearUnidade(UNIDADE)
		negociacaoId = await semearNegociacao(UNIDADE)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const renda = (tipo: 'FORMAL' | 'INFORMAL') =>
		db.update(cliente).set({ rendaTipo: tipo }).where(eq(cliente.id, CLIENTE_ID))

	const vivosEmEnvio = (tipo: TipoDocumento) =>
		db
			.select()
			.from(documento)
			.where(
				and(
					eq(documento.clienteId, CLIENTE_ID),
					eq(documento.tipo, tipo),
					eq(documento.situacao, 'ENVIANDO'),
				),
			)

	it('dois toques ao mesmo tempo: uma intenção só, e a mesma volta aos dois', async () => {
		// task 105: a vaga única da segunda leva é o FGTS de quem tem carteira assinada
		await renda('FORMAL')
		const pedido = { ...ARQUIVO, tipo: TipoDocumento.FGTS }
		const [a, b] = await Promise.all([
			usecase.execute(pedido, { clienteId: CLIENTE_ID }),
			usecase.execute(pedido, { clienteId: CLIENTE_ID }),
		])
		expect(a.documentoId).toBe(b.documentoId)
		expect(await db.select().from(documento).where(eq(documento.clienteId, CLIENTE_ID))).toHaveLength(1)
	})

	it('dois contracheques diferentes ao mesmo tempo para uma vaga só: só um fica em envio (I1)', async () => {
		await renda('FORMAL')
		const documentos = testBed.resolve<DocumentoRepository>(DocumentoRepository)
		const doCorretor = (situacao: 'APROVADO' | 'DEVOLVIDO') => {
			const d = Documento.criar({
				clienteId: CLIENTE_ID,
				negociacaoId,
				tipo: TipoDocumento.CONTRACHEQUE,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: `${situacao}.pdf`,
				contentType: 'application/pdf',
				tamanhoBytes: 10,
				anexadoPor: CORRETOR_ID,
				tentativa: 1,
			})
			d.confirmarEnvio()
			if (situacao === 'APROVADO') d.aprovar(CORRESPONDENTE_ID)
			else d.devolver(CORRESPONDENTE_ID, 'ilegível')
			return documentos.save(d)
		}
		await doCorretor('APROVADO')
		await doCorretor('DEVOLVIDO')

		const pedido = (nomeArquivo: string) => ({ ...ARQUIVO, nomeArquivo, tipo: TipoDocumento.CONTRACHEQUE })
		await Promise.all([
			usecase.execute(pedido('um.pdf'), { clienteId: CLIENTE_ID }),
			usecase.execute(pedido('dois.pdf'), { clienteId: CLIENTE_ID }),
		])
		expect(await vivosEmEnvio(TipoDocumento.CONTRACHEQUE)).toHaveLength(1)
	})
})
