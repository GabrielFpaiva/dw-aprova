import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { MockJornadaRepository } from '@jornada/repositories'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { ZodError } from 'zod'
import { ConfirmarDocumentoDoOnboarding } from './ConfirmarDocumentoDoOnboarding'
import { EnviarDocumentoDoOnboarding } from './EnviarDocumentoDoOnboarding'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const OUTRO_CLIENTE = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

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
	let clientes: MockClienteRepository
	let storage: MockDocumentoStorage

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria', 'regra_operacional'])
		documentos = new MockDocumentoRepository()
		jornadas = new MockJornadaRepository()
		clientes = new MockClienteRepository()
		storage = new MockDocumentoStorage()
	})

	/**
	 * Percorre a máquina de estados até o passo da renda — o mesmo caminho de
	 * `ateIdentidadeConfirmada` em `Jornada.test.ts` — e grava a renda no cliente, que é onde ela mora
	 * (spec 2026-09-28). `tipoRenda: null` para a jornada ainda em `PODE_CONTINUAR`, cliente sem renda.
	 */
	const semear = async (tipoRenda: TipoRenda | null) => {
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: null,
				renda: tipoRenda ? { tipo: tipoRenda, valorMensalCentavos: null } : null,
			}),
		)
		const jornada = Jornada.create({ clienteId: CLIENTE })
		jornada.serasaLiberou()

		if (tipoRenda !== null) {
			jornada.documentoEnviado()
			jornada.faceConfirmada()
			jornada.rendaInformada(tipoRenda)
		}

		await jornadas.save(jornada)
	}

	const enviar = (repositorioDeDocumentos: MockDocumentoRepository = documentos) =>
		new EnviarDocumentoDoOnboarding(repositorioDeDocumentos, jornadas, storage, clientes).execute(entrada(), {
			clienteId: CLIENTE,
		})

	it('o tipo sai da renda do cliente, não do corpo da requisição', async () => {
		await semear(TipoRenda.FORMAL)

		const { documentoId } = await enviar()

		expect((await documentos.findById(documentoId))?.tipo).toBe(TipoDocumento.CONTRACHEQUE)
	})

	it('deixa o evento em nome do próprio cliente, pelo token', async () => {
		await semear(TipoRenda.FORMAL)

		const { documentoId } = await enviar()

		expect((await eventosDe('enviar_documento_do_onboarding'))[0]).toMatchObject({
			entidadeId: documentoId,
			clienteId: CLIENTE,
			autorTipo: 'CLIENTE',
			autorId: CLIENTE,
			dados: { tipo: TipoDocumento.CONTRACHEQUE },
		})
	})

	it('o informal não manda documento na entrada: TIPO_NAO_EXIGIDO, sem documento criado', async () => {
		await semear(TipoRenda.INFORMAL)

		const { error } = await tryCatchAsync(() => enviar())

		expect((error as BaseError).code).toBe('TIPO_NAO_EXIGIDO')
		expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(0)
	})

	/** Este é o contador que nunca foi alimentado. Antes desta task, `ObterJornada` devolvia 0 para sempre. */
	it('não incrementa o contador antes da confirmação do upload', async () => {
		await semear(TipoRenda.FORMAL)

		await enviar()

		expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(0)
	})

	/**
	 * Dois do MESMO tipo, sem negociação. É o que o índice único parcial deixa passar de
	 * propósito — a prova contra o Postgres de verdade está em
	 * `EnviarDocumentoDoOnboarding.integracao.test.ts`.
	 */
	it('aceita os dois contracheques que a entrada exige', async () => {
		await semear(TipoRenda.FORMAL)

		for (let i = 0; i < 2; i++) await enviar()

		expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(2)
		expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(0)
	})

	it('o cliente não envia no nome de outro — o id sai do ctx', async () => {
		await semear(TipoRenda.FORMAL)

		const { documentoId } = await enviar()

		expect((await documentos.findById(documentoId))?.clienteId.value).toBe(CLIENTE)
	})

	/**
	 * O schema de entrada não tem campo `clienteId`, e o Zod descarta chave desconhecida por
	 * padrão — a proteção já é estrutural. Este teste declara isso: um `clienteId` estranho
	 * no corpo não muda de quem é o documento, porque `handle()` nunca olha o corpo para
	 * isso, só `ctx.clienteId`. Sem este teste, a proteção fica implícita — uma mudança
	 * futura no schema (um `.passthrough()`, por exemplo) não acusaria nada aqui.
	 */
	it('um clienteId estranho no corpo não muda o dono do documento', async () => {
		await semear(TipoRenda.FORMAL)

		const { documentoId } = await new EnviarDocumentoDoOnboarding(
			documentos,
			jornadas,
			storage,
			clientes,
		).execute({ ...entrada(), clienteId: OUTRO_CLIENTE }, { clienteId: CLIENTE })

		expect((await documentos.findById(documentoId))?.clienteId.value).toBe(CLIENTE)
		expect((await documentos.findById(documentoId))?.clienteId.value).not.toBe(OUTRO_CLIENTE)
	})

	/** O app segue o mesmo limite da G05 que o Hub. */
	it('acima do limite salvo na G05, recusa dizendo o limite, sem gravar', async () => {
		await semear(TipoRenda.FORMAL)
		await db.insert(regraOperacional).values({ tamanhoMaximoMb: 1 })

		const erro = await erroDe(
			new EnviarDocumentoDoOnboarding(documentos, jornadas, storage, clientes).execute(
				{ ...entrada(), tamanhoBytes: 2 * 1024 * 1024 },
				{ clienteId: CLIENTE },
			),
		)

		expect(erro).toMatchObject({ code: 'ARQUIVO_ACIMA_DO_LIMITE', details: { limiteMb: 1 } })
		expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(0)
	})

	it('sem tipo de renda escolhido, recusa', async () => {
		await semear(null)

		const { error } = await tryCatchAsync(() => enviar())

		expect((error as BaseError).code).toBe('TIPO_RENDA_NAO_ESCOLHIDO')
	})

	it('o documento e o contador sobem juntos ou não sobem', async () => {
		await semear(TipoRenda.FORMAL)
		const quebrado = new DocumentoRepositoryQuebrado()

		await tryCatchAsync(() => enviar(quebrado))

		expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(0)
	})

	describe('comprovante de residência (task 29, frente 4)', () => {
		const COMPROVANTE = {
			...entrada(),
			nomeArquivo: 'conta-de-luz.pdf',
			tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
		}

		/** A renda no cliente (quando dada) e a jornada no estado, pelo caminho da identidade no celular. */
		const levarA = async (estado: EstadoJornada, renda: TipoRenda | null) => {
			await clientes.save(
				Cliente.restore({
					id: CLIENTE,
					cpf: '52998224725',
					nome: null,
					email: null,
					telefone: null,
					corretorId: null,
					renda: renda ? { tipo: renda, valorMensalCentavos: null } : null,
				}),
			)
			const jornada = Jornada.create({ clienteId: CLIENTE })
			jornada.liberadaSemConsulta()
			jornada.identidadeDecidida(true)
			if (renda) jornada.rendaInformada(renda)
			expect(jornada.estado).toBe(estado)
			await jornadas.save(jornada)
		}
		const iniciar = (corpo: object) =>
			new EnviarDocumentoDoOnboarding(documentos, jornadas, storage, clientes).execute(corpo, {
				clienteId: CLIENTE,
			})
		const confirmar = (id: string) =>
			new ConfirmarDocumentoDoOnboarding(
				documentos,
				jornadas,
				storage,
				clientes,
				new MockPreAnaliseRepository(),
				new MockNegociacaoRepository(),
				new MockProcessoCaixaRepository(new MockNegociacaoRepository()),
				new MockUsuarioRepository(),
				new MockProcessosDoCorrespondente(),
			).execute({ id }, { clienteId: CLIENTE })

		it('entra com a renda escolhida e, confirmado, não conta como contracheque', async () => {
			await levarA(EstadoJornada.TIPO_RENDA_ESCOLHIDO, TipoRenda.FORMAL)
			const { documentoId } = await iniciar(COMPROVANTE)
			expect((await documentos.findById(documentoId))?.tipo).toBe(TipoDocumento.COMPROVANTE_RESIDENCIA)
			storage.enviados.set(`documento/${documentoId}`, {
				bytes: new Uint8Array(COMPROVANTE.tamanhoBytes),
				contentType: 'application/pdf',
			})
			expect(await confirmar(documentoId)).toEqual({
				situacao: SituacaoDocumento.AGUARDANDO_REVISAO,
				documentosEnviados: 0,
			})
			expect((await jornadas.findByClienteId(CLIENTE))?.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		})

		it('o informal manda o comprovante com a renda escolhida', async () => {
			await levarA(EstadoJornada.TIPO_RENDA_ESCOLHIDO, TipoRenda.INFORMAL)
			const { documentoId } = await iniciar(COMPROVANTE)
			expect(documentoId).toBeString()
		})

		it('antes da renda: TRANSICAO_INVALIDA, sem documento criado', async () => {
			await levarA(EstadoJornada.IDENTIDADE_CONFIRMADA, null)
			expect(await erroDe(iniciar(COMPROVANTE))).toMatchObject({ code: 'TRANSICAO_INVALIDA' })
			expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(0)
		})

		it('o documento de identidade não entra por aqui: vem da identidade no celular', async () => {
			await levarA(EstadoJornada.TIPO_RENDA_ESCOLHIDO, TipoRenda.FORMAL)
			const erro = await iniciar({ ...entrada(), tipo: TipoDocumento.RG_CPF }).catch(e => e)
			expect(erro).toBeInstanceOf(ZodError)
		})

		/**
		 * O Gabriel, sobre a #297 (20/10): o extrato do informal entra pela entrada quando a primeira leva o pede, e com
		 * a task 105 ela pede um. Conta na jornada como documento de renda; o segundo não tem vaga, e o contracheque,
		 * que a renda informal não pede, também não.
		 */
		it('o informal manda um extrato, que conta na jornada; o segundo e o contracheque, TIPO_NAO_EXIGIDO', async () => {
			await levarA(EstadoJornada.TIPO_RENDA_ESCOLHIDO, TipoRenda.INFORMAL)
			const EXTRATO = { ...entrada(), nomeArquivo: 'extrato.pdf', tipo: TipoDocumento.EXTRATO_BANCARIO }
			const { documentoId } = await iniciar(EXTRATO)
			storage.enviados.set(`documento/${documentoId}`, {
				bytes: new Uint8Array(EXTRATO.tamanhoBytes),
				contentType: 'application/pdf',
			})
			expect(await confirmar(documentoId)).toEqual({
				situacao: SituacaoDocumento.AGUARDANDO_REVISAO,
				documentosEnviados: 1,
			})
			expect((await jornadas.findByClienteId(CLIENTE))?.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)

			expect(await erroDe(iniciar(EXTRATO))).toMatchObject({
				code: 'TIPO_NAO_EXIGIDO',
				details: { tipo: TipoDocumento.EXTRATO_BANCARIO },
			})
			expect(await erroDe(iniciar(entrada()))).toMatchObject({
				code: 'TIPO_NAO_EXIGIDO',
				details: { tipo: TipoDocumento.CONTRACHEQUE },
			})
			expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(1)
		})

		it('o formal não manda extrato: TIPO_NAO_EXIGIDO, sem documento criado', async () => {
			await levarA(EstadoJornada.TIPO_RENDA_ESCOLHIDO, TipoRenda.FORMAL)
			const erro = await erroDe(iniciar({ ...entrada(), tipo: TipoDocumento.EXTRATO_BANCARIO }))
			expect(erro).toMatchObject({
				code: 'TIPO_NAO_EXIGIDO',
				details: { tipo: TipoDocumento.EXTRATO_BANCARIO },
			})
			expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(0)
		})

		it('com os dois contracheques já recebidos, o terceiro é recusado: a vaga é do tipo, não do contador', async () => {
			await levarA(EstadoJornada.TIPO_RENDA_ESCOLHIDO, TipoRenda.FORMAL)
			for (let i = 0; i < 2; i++) {
				const { documentoId } = await iniciar(entrada())
				storage.enviados.set(`documento/${documentoId}`, {
					bytes: new Uint8Array(entrada().tamanhoBytes),
					contentType: 'application/pdf',
				})
				await confirmar(documentoId)
			}
			expect(await erroDe(iniciar(entrada()))).toMatchObject({
				code: 'TIPO_NAO_EXIGIDO',
				details: { tipo: TipoDocumento.CONTRACHEQUE },
			})
		})

		it('sem tipo, é contracheque, como antes', async () => {
			await levarA(EstadoJornada.TIPO_RENDA_ESCOLHIDO, TipoRenda.FORMAL)
			const { documentoId } = await iniciar(entrada())
			expect((await documentos.findById(documentoId))?.tipo).toBe(TipoDocumento.CONTRACHEQUE)
		})
	})
})
