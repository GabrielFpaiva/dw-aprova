import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { INSTANCE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { interesse as interesseTable } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { AvancarInteresse } from './AvancarInteresse'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const esperar = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Review da #133: a checagem do `de` lia o interesse sem trava. "Cliente escolheu a unidade" numa
 * aba e "Agendar visita" na outra passavam as duas, e a última gravação sobrescrevia a primeira.
 */
describe('AvancarInteresse · corrida', () => {
	let testBed: TestBed
	let usecase: AvancarInteresse
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, ESTOQUE_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		usecase = testBed.resolve(AvancarInteresse)
		interesses = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE, { numero: '101' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('a outra aba mudou a etapa enquanto esta esperava: recusa, e não sobrescreve', async () => {
		const interesse = Interesse.criar({ clienteId: CLIENTE_ID, unidadeId: UNIDADE, corretorId: CORRETOR_ID })
		interesse.avancar()
		await interesses.save(interesse)
		const id = interesse.id.value

		let avanco: ReturnType<typeof tryCatchAsync<unknown>> | undefined
		// A outra aba (o agendamento) segura a linha e muda a etapa; esta pede o avanço no meio.
		await db.transaction(async tx => {
			await tx.select().from(interesseTable).where(eq(interesseTable.id, id)).for('update')
			avanco = tryCatchAsync(() => usecase.execute({ id, de: EstadoInteresse.CONTATO_REALIZADO }, corretor))
			await esperar(300)
			await tx
				.update(interesseTable)
				.set({ estado: EstadoInteresse.VISITA_AGENDADA })
				.where(eq(interesseTable.id, id))
		})
		const { error } = await (avanco as NonNullable<typeof avanco>)

		expect((error as BaseError).code).toBe('INTERESSE_MUDOU_DE_ETAPA')
		expect((await interesses.findById(id))?.estado).toBe(EstadoInteresse.VISITA_AGENDADA)
	})
})
