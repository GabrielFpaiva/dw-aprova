import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoCivil } from '@cliente/enums'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { db } from '@shared/db/drizzle'
import { cliente, negociacao } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	eventosDe,
	NEGOCIACAO_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { ZodError } from 'zod'
import { DeclararMeuEstadoCivil } from './DeclararMeuEstadoCivil'

const CTX = { clienteId: CLIENTE_ID }
/** Os estados em que a 05B ainda aceita a renda (D-10): os de `InformarRenda`. */
const DA_RENDA: readonly EstadoJornada[] = [
	EstadoJornada.IDENTIDADE_CONFIRMADA,
	EstadoJornada.TIPO_RENDA_ESCOLHIDO,
	EstadoJornada.DOCUMENTOS_PENDENTES,
]
const FORA_DA_RENDA = Object.values(EstadoJornada).filter(e => !DA_RENDA.includes(e))

/**
 * Task 106, D-10: o cliente declara o estado civil pelo app. Aceita com o estado civil ainda nulo (a 20.1, em
 * qualquer etapa) ou com a jornada nos estados da renda e sem negociação viva; fora disso, com o estado civil já
 * declarado, 409. O
 * corretor continua trocando pela B09 (`DeclararEstadoCivil`).
 */
describe('DeclararMeuEstadoCivil', () => {
	let bed: TestBed
	let usecase: DeclararMeuEstadoCivil
	let clientes: ClienteRepository
	let jornadas: JornadaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, JORNADA_REGISTRY, NEGOCIACAO_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(DeclararMeuEstadoCivil)
		clientes = bed.resolve(ClienteRepository)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const jornadaEm = async (estado: EstadoJornada) => {
		await jornadas.save(
			Jornada.restore({ id: crypto.randomUUID(), clienteId: CLIENTE_ID, estado, documentosEnviados: 0 }),
		)
	}
	const declaradoComo = async (estado: EstadoCivil) => {
		const cliente = await clientes.findById(CLIENTE_ID)
		if (!cliente) throw new Error('cliente do cenário não semeado')
		cliente.declararEstadoCivil(estado)
		await clientes.save(cliente)
	}
	const estadoCivilDoCliente = async () => (await clientes.findById(CLIENTE_ID))?.estadoCivil

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		const { error } = await tryCatchAsync(() => usecase.execute({ estadoCivil: EstadoCivil.CASADO }))
		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('valor fora da lista é entrada inválida', async () => {
		const { error } = await tryCatchAsync(() => usecase.execute({ estadoCivil: 'NOIVO' }, CTX))
		expect(error).toBeInstanceOf(ZodError)
	})

	for (const estado of Object.values(EstadoJornada)) {
		it(`o estado civil nulo aceita com a jornada em ${estado}, e a auditoria guarda de e para com o cliente por autor`, async () => {
			await jornadaEm(estado)

			expect(await usecase.execute({ estadoCivil: EstadoCivil.CASADO }, CTX)).toEqual({
				estadoCivil: EstadoCivil.CASADO,
			})
			expect(await estadoCivilDoCliente()).toBe(EstadoCivil.CASADO)
			const eventos = await eventosDe('declarar_estado_civil')
			expect(eventos).toHaveLength(1)
			expect(eventos[0]).toMatchObject({
				entidade: 'cliente',
				entidadeId: CLIENTE_ID,
				clienteId: CLIENTE_ID,
				dados: { de: null, para: 'CASADO' },
				autorTipo: 'CLIENTE',
				autorId: CLIENTE_ID,
			})
		})
	}

	it('o estado civil nulo aceita também sem jornada', async () => {
		expect(await usecase.execute({ estadoCivil: EstadoCivil.VIUVO }, CTX)).toEqual({
			estadoCivil: EstadoCivil.VIUVO,
		})
		expect(await estadoCivilDoCliente()).toBe(EstadoCivil.VIUVO)
	})

	for (const estado of DA_RENDA) {
		it(`declarado, troca com a jornada em ${estado} e audita o de`, async () => {
			await declaradoComo(EstadoCivil.SOLTEIRO)
			await jornadaEm(estado)

			expect(await usecase.execute({ estadoCivil: EstadoCivil.UNIAO_ESTAVEL }, CTX)).toEqual({
				estadoCivil: EstadoCivil.UNIAO_ESTAVEL,
			})
			expect(await estadoCivilDoCliente()).toBe(EstadoCivil.UNIAO_ESTAVEL)
			expect((await eventosDe('declarar_estado_civil')).map(e => e.dados)).toEqual([
				{ de: 'SOLTEIRO', para: 'UNIAO_ESTAVEL' },
			])
		})
	}

	for (const estado of FORA_DA_RENDA) {
		it(`declarado, com a jornada em ${estado}: 409 ESTADO_CIVIL_JA_DECLARADO, e nada muda`, async () => {
			await declaradoComo(EstadoCivil.SOLTEIRO)
			await jornadaEm(estado)

			const { error } = await tryCatchAsync(() => usecase.execute({ estadoCivil: EstadoCivil.CASADO }, CTX))

			expect((error as BaseError).code).toBe('ESTADO_CIVIL_JA_DECLARADO')
			expect(await estadoCivilDoCliente()).toBe(EstadoCivil.SOLTEIRO)
			expect(await eventosDe('declarar_estado_civil')).toHaveLength(0)
		})
	}

	it('declarado e sem jornada: 409 também (a regra é da jornada que existe)', async () => {
		await declaradoComo(EstadoCivil.SOLTEIRO)

		const { error } = await tryCatchAsync(() => usecase.execute({ estadoCivil: EstadoCivil.CASADO }, CTX))

		expect((error as BaseError).code).toBe('ESTADO_CIVIL_JA_DECLARADO')
		expect(await estadoCivilDoCliente()).toBe(EstadoCivil.SOLTEIRO)
	})

	/** A 05B manda o PUT a cada toque na renda: o igual responde igual e não deixa rastro. */
	it('o mesmo valor: a mesma resposta, sem gravar nem auditar (nos estados da renda)', async () => {
		await declaradoComo(EstadoCivil.CASADO)
		await jornadaEm(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		const antes = await clientes.findById(CLIENTE_ID)

		expect(await usecase.execute({ estadoCivil: EstadoCivil.CASADO }, CTX)).toEqual({
			estadoCivil: EstadoCivil.CASADO,
		})

		expect(await eventosDe('declarar_estado_civil')).toHaveLength(0)
		expect(await estadoCivilDoCliente()).toBe(EstadoCivil.CASADO)
		expect(await clientes.findById(CLIENTE_ID)).toEqual(antes)
	})

	it('o mesmo valor fora dos estados da renda não é 409: o PUT repetido segue igual', async () => {
		await declaradoComo(EstadoCivil.CASADO)
		await jornadaEm(EstadoJornada.EM_ANALISE)

		expect(await usecase.execute({ estadoCivil: EstadoCivil.CASADO }, CTX)).toEqual({
			estadoCivil: EstadoCivil.CASADO,
		})
		expect(await eventosDe('declarar_estado_civil')).toHaveLength(0)
	})

	it('o igual declarado duas vezes seguidas grava um evento só', async () => {
		await usecase.execute({ estadoCivil: EstadoCivil.CASADO }, CTX)
		await usecase.execute({ estadoCivil: EstadoCivil.CASADO }, CTX)

		expect(await eventosDe('declarar_estado_civil')).toHaveLength(1)
	})

	/**
	 * D-10 emendada (revisão de 21/10): para o cliente de origem Hub a negociação corre junto com a jornada do app em
	 * qualquer etapa, e a etapa sozinha deixava trocar o estado civil com a certidão já aprovada. Com a negociação
	 * viva, quem troca é o corretor pela B09.
	 */
	describe('com negociação viva do cliente', () => {
		const UNIDADE = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'
		const comNegociacao = async (etapa?: EtapaNegociacao) => {
			await semearEquipeCompleta()
			await semearUnidade(UNIDADE)
			await semearNegociacao(UNIDADE)
			if (etapa) await db.update(negociacao).set({ etapa }).where(eq(negociacao.id, NEGOCIACAO_ID))
		}
		const daOrigem = async (origem: 'APP' | 'HUB') => {
			await db.update(cliente).set({ origem }).where(eq(cliente.id, CLIENTE_ID))
		}

		for (const origem of ['HUB', 'APP'] as const) {
			it(`origem ${origem}, CASADO declarado, jornada em DOCUMENTOS_PENDENTES: 409 ESTADO_CIVIL_JA_DECLARADO, e nada muda`, async () => {
				await daOrigem(origem)
				await declaradoComo(EstadoCivil.CASADO)
				await jornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES)
				await comNegociacao()

				const { error } = await tryCatchAsync(() =>
					usecase.execute({ estadoCivil: EstadoCivil.SOLTEIRO }, CTX),
				)

				expect((error as BaseError | null)?.code).toBe('ESTADO_CIVIL_JA_DECLARADO')
				expect(await estadoCivilDoCliente()).toBe(EstadoCivil.CASADO)
				expect(await eventosDe('declarar_estado_civil')).toHaveLength(0)
			})
		}

		it('sem negociação, o mesmo cenário aceita', async () => {
			await daOrigem('HUB')
			await declaradoComo(EstadoCivil.CASADO)
			await jornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES)

			expect(await usecase.execute({ estadoCivil: EstadoCivil.SOLTEIRO }, CTX)).toEqual({
				estadoCivil: EstadoCivil.SOLTEIRO,
			})
			expect(await estadoCivilDoCliente()).toBe(EstadoCivil.SOLTEIRO)
		})

		it('com a negociação cancelada (não viva), aceita', async () => {
			await daOrigem('HUB')
			await declaradoComo(EstadoCivil.CASADO)
			await jornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES)
			await comNegociacao(EtapaNegociacao.CANCELADA)

			expect(await usecase.execute({ estadoCivil: EstadoCivil.SOLTEIRO }, CTX)).toEqual({
				estadoCivil: EstadoCivil.SOLTEIRO,
			})
		})

		it('o estado civil nulo continua aceito, mesmo com a negociação viva', async () => {
			await daOrigem('HUB')
			await jornadaEm(EstadoJornada.EM_ANALISE)
			await comNegociacao()

			expect(await usecase.execute({ estadoCivil: EstadoCivil.CASADO }, CTX)).toEqual({
				estadoCivil: EstadoCivil.CASADO,
			})
			expect(await estadoCivilDoCliente()).toBe(EstadoCivil.CASADO)
		})
	})
})
