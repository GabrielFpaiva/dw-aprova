import { MockDocumentoStorage } from '@shared/storage'
import { ConfirmarDocumentoDoOnboarding } from './ConfirmarDocumentoDoOnboarding'
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { RendaDeclarada } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { DrizzleProcessosDoCorrespondente, DrizzleUsuarioRepository } from '@equipe/repositories'
import { DrizzleProcessoCaixaRepository } from '@financiamento/repositories'
import { Jornada } from '@jornada/entities'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { DrizzleNegociacaoRepository } from '@negociacao/repositories'
import { DrizzlePreAnaliseRepository } from '@pre-analise/repositories'
import { SHARED_REGISTRY } from '@shared/registry'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { EnviarDocumentoDoOnboarding } from './EnviarDocumentoDoOnboarding'

/**
 * A prova contra o Postgres de verdade de que o índice único parcial
 * `documento_tipo_vivo_unico` — que carrega `negociacao_id is not null` desde a migration
 * 0010 — não barra os quatro documentos do mesmo tipo que o onboarding exige. O insert cru
 * já está coberto em `documento.constraints.test.ts`; este teste prova o mesmo pelo caminho
 * de verdade do usecase, com o Mock trocado pelo Drizzle.
 */
describe('EnviarDocumentoDoOnboarding · integração', () => {
	let testBed: TestBed
	let documentos: DocumentoRepository
	let jornadas: JornadaRepository
	let clientes: ClienteRepository
	let usecase: EnviarDocumentoDoOnboarding
	let storage: MockDocumentoStorage

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [DOCUMENTO_REGISTRY, JORNADA_REGISTRY, CLIENTE_REGISTRY, SHARED_REGISTRY],
			tables: TABELAS,
		})
		documentos = testBed.resolve(DocumentoRepository)
		jornadas = testBed.resolve(JornadaRepository)
		clientes = testBed.resolve(ClienteRepository)
		storage = new MockDocumentoStorage()
		usecase = new EnviarDocumentoDoOnboarding(documentos, jornadas, storage, clientes)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCliente(CLIENTE_ID)
		const cliente = await clientes.findById(CLIENTE_ID)
		if (!cliente) throw new Error('cliente do cenário não semeado')
		cliente.declararRenda(RendaDeclarada.criar({ tipo: TipoRenda.FORMAL }))
		await clientes.save(cliente)

		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		jornada.serasaLiberou()
		jornada.documentoEnviado()
		jornada.faceConfirmada()
		jornada.rendaInformada(TipoRenda.FORMAL)
		await jornadas.save(jornada)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('aceita os dois contracheques da entrada contra o índice único de verdade', async () => {
		for (let i = 0; i < 2; i++) {
			await usecase.execute(
				{ nomeArquivo: `contracheque-${i}.pdf`, contentType: 'application/pdf', tamanhoBytes: 500_000 },
				{ clienteId: CLIENTE_ID },
			)
		}

		expect(await documentos.findDoCliente(CLIENTE_ID)).toHaveLength(2)
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.documentosEnviados).toBe(0)
	})
	it('confirmações concorrentes de dois arquivos não perdem incrementos nem contam repetição', async () => {
		const ids: string[] = []
		for (let i = 0; i < 2; i++) {
			const { documentoId } = await usecase.execute(
				{ nomeArquivo: `renda-${i}.pdf`, contentType: 'application/pdf', tamanhoBytes: 1000 },
				{ clienteId: CLIENTE_ID },
			)
			ids.push(documentoId)
			storage.enviados.set(`documento/${documentoId}`, {
				bytes: new Uint8Array(1000),
				contentType: 'application/pdf',
			})
		}
		const confirmar = new ConfirmarDocumentoDoOnboarding(
			documentos,
			jornadas,
			storage,
			clientes,
			new DrizzlePreAnaliseRepository(),
			new DrizzleNegociacaoRepository(),
			new DrizzleProcessoCaixaRepository(),
			new DrizzleUsuarioRepository(),
			new DrizzleProcessosDoCorrespondente(),
		)
		await Promise.all([...ids, ...ids].map(id => confirmar.execute({ id }, { clienteId: CLIENTE_ID })))
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.documentosEnviados).toBe(2)
		expect((await documentos.findDoCliente(CLIENTE_ID)).every(d => d.situacao === 'AGUARDANDO_REVISAO')).toBe(
			true,
		)
	})
})
