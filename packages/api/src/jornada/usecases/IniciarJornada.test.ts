import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { IniciarJornada } from './IniciarJornada'

describe('IniciarJornada', () => {
	let testBed: TestBed
	let repository: JornadaRepository
	let iniciarJornada: IniciarJornada

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(JornadaRepository)
		iniciarJornada = testBed.resolve(IniciarJornada)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCliente()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('cria a jornada em CPF_INFORMADO', async () => {
		const { jornadaId } = await iniciarJornada.execute({ clienteId: CLIENTE_ID })

		expect((await repository.findById(jornadaId))?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})

	it('deixa o evento de auditoria, com o próprio cliente como autor', async () => {
		const { jornadaId } = await iniciarJornada.execute({ clienteId: CLIENTE_ID })

		const [evento] = await eventosDe('iniciar_jornada')
		expect(evento).toMatchObject({
			entidade: 'jornada',
			entidadeId: jornadaId,
			clienteId: CLIENTE_ID,
			autorTipo: 'CLIENTE',
			autorId: CLIENTE_ID,
		})
	})

	it('recusa iniciar duas vezes para o mesmo cliente', async () => {
		await iniciarJornada.execute({ clienteId: CLIENTE_ID })

		const { error } = await tryCatchAsync(() => iniciarJornada.execute({ clienteId: CLIENTE_ID }))

		expect((error as BaseError).code).toBe('JORNADA_JA_INICIADA')
	})

	it('recusa clienteId que não é uuid', async () => {
		const { error } = await tryCatchAsync(() => iniciarJornada.execute({ clienteId: 'nao-e-uuid' }))

		expect(error).not.toBeNull()
	})

	// O usecase consultava e só então gravava: duas requisições simultâneas passavam as duas
	// pelo `if (existente)`. O unique em `cliente_id` salvava o dado, mas o erro do Postgres
	// não estava mapeado e o cliente levava 500 no primeiro toque do app — onde duplo toque
	// no botão já reproduz.
	it('sob corrida, deixa exatamente uma jornada nascer', async () => {
		const resultados = await Promise.allSettled([
			iniciarJornada.execute({ clienteId: CLIENTE_ID }),
			iniciarJornada.execute({ clienteId: CLIENTE_ID }),
		])

		const vencedoras = resultados.filter(r => r.status === 'fulfilled')
		const perdedoras = resultados.filter(r => r.status === 'rejected')

		expect(vencedoras).toHaveLength(1)
		expect(perdedoras).toHaveLength(1)
	})

	it('sob corrida, a perdedora recebe JORNADA_JA_INICIADA e não erro de banco', async () => {
		const resultados = await Promise.allSettled([
			iniciarJornada.execute({ clienteId: CLIENTE_ID }),
			iniciarJornada.execute({ clienteId: CLIENTE_ID }),
		])

		const perdedora = resultados.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined

		expect((perdedora?.reason as BaseError | undefined)?.code).toBe('JORNADA_JA_INICIADA')
	})
})
