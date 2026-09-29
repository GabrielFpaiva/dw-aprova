import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	interesse as interesseTable,
	visitaLembrete as visitaLembreteTable,
	visita as visitaTable,
} from '@shared/db/drizzle/schema'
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
import { INSTANCE_REGISTRY } from '@visita/registry'
import { VisitaRepository } from '@visita/repositories'
import { eq } from 'drizzle-orm'
import { AgendarVisita } from './AgendarVisita'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const daquiA = (horas: number) => new Date(Date.now() + horas * 60 * 60 * 1000)

describe('AgendarVisita · corrida', () => {
	let testBed: TestBed
	let usecase: AgendarVisita
	let interesses: InteresseRepository
	let visitas: VisitaRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = testBed.resolve(AgendarVisita)
		interesses = testBed.resolve(InteresseRepository)
		visitas = testBed.resolve(VisitaRepository)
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

	const comContato = async () => {
		const interesse = Interesse.criar({ clienteId: CLIENTE_ID, unidadeId: UNIDADE, corretorId: CORRETOR_ID })
		interesse.avancar()
		if (interesse.estado !== EstadoInteresse.CONTATO_REALIZADO) {
			throw new Error('cenário inválido: o interesse não chegou em CONTATO_REALIZADO')
		}
		await interesses.save(interesse)
		return interesse.id.value
	}

	/**
	 * Duas requisições no mesmo interesse, ao mesmo tempo. Quem arbitra é o índice parcial:
	 * as duas transações leem "não existe" antes de qualquer uma escrever, então um SELECT
	 * antes não decidiria nada.
	 */
	it('duas simultâneas no mesmo interesse: uma vence, a outra recebe erro de negócio', async () => {
		const interesseId = await comContato()
		const entrada = { interesseId, inicioEm: daquiA(72), local: 'Estande de vendas' }

		const [primeira, segunda] = await Promise.all([
			tryCatchAsync(() => usecase.execute(entrada, corretor)),
			tryCatchAsync(() => usecase.execute({ ...entrada, inicioEm: daquiA(96) }, corretor)),
		])

		const vencedoras = [primeira, segunda].filter(r => r.error === null)
		const perdedoras = [primeira, segunda].filter(r => r.error !== null)

		expect(vencedoras).toHaveLength(1)
		expect(perdedoras).toHaveLength(1)
		const perdedora = perdedoras[0] as (typeof perdedoras)[number]
		expect((perdedora.error as BaseError<string>).code).toBe('VISITA_JA_AGENDADA')
	})

	/**
	 * A visita, a etapa do interesse e a fila de lembretes são uma transação só. Se a
	 * gravação da visita falhar, nada pode sobrar — lembrete de visita que não existe é
	 * aviso que o cliente recebe sobre um compromisso que ninguém marcou.
	 */
	it('a derrota na corrida não deixa lembrete nem etapa avançada para trás', async () => {
		const interesseId = await comContato()
		const entrada = { interesseId, inicioEm: daquiA(72), local: 'Estande de vendas' }

		await usecase.execute(entrada, corretor)
		await tryCatchAsync(() => usecase.execute({ ...entrada, inicioEm: daquiA(96) }, corretor))

		const viva = await visitas.findVivaDoInteresse(interesseId)
		expect(viva).not.toBeNull()

		/**
		 * Contagem global, não só a fila da vencedora: se a transação perdedora tivesse
		 * vazado uma visita e lembretes sob outro id, a asserção anterior passaria igual.
		 * Só existe uma visita e uma fila de três lembretes no banco inteiro — nenhum órfão.
		 */
		const todas = await db.select().from(visitaTable)
		expect(todas).toHaveLength(1)
		const fila = await db.select().from(visitaLembreteTable)
		expect(fila).toHaveLength(3)
		expect((await interesses.findById(interesseId))?.estado).toBe(EstadoInteresse.VISITA_AGENDADA)
	})

	/**
	 * Review da #133: o interesse era lido sem trava. Com o "Cliente escolheu a unidade" gravando na
	 * outra aba, o agendamento lia `CONTATO_REALIZADO`, avançava e sobrescrevia a escolha com
	 * `VISITA_AGENDADA`. Com a trava, ele lê a escolha e agenda sem mexer na etapa.
	 */
	it('a escolha da unidade na outra aba não é sobrescrita pelo agendamento', async () => {
		const interesseId = await comContato()
		const esperar = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

		let agendamento: Promise<unknown> | undefined
		await db.transaction(async tx => {
			await tx.select().from(interesseTable).where(eq(interesseTable.id, interesseId)).for('update')
			agendamento = usecase.execute(
				{ interesseId, inicioEm: daquiA(72), local: 'Estande de vendas' },
				corretor,
			)
			await esperar(300)
			await tx
				.update(interesseTable)
				.set({ estado: EstadoInteresse.UNIDADE_ESCOLHIDA })
				.where(eq(interesseTable.id, interesseId))
		})
		await agendamento

		expect((await interesses.findById(interesseId))?.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
		expect(await visitas.findVivaDoInteresse(interesseId)).not.toBeNull()
	})
})
