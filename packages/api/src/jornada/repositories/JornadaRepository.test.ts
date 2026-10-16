import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { db } from '@shared/db/drizzle'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { JornadaRepository } from './JornadaRepository'

describe('JornadaRepository', () => {
	let testBed: TestBed
	let repository: JornadaRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCliente()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('devolve null quando o cliente não tem jornada', async () => {
		expect(await repository.findByClienteId(CLIENTE_ID)).toBeNull()
	})

	it('salva e lê de volta pelo cliente', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		await repository.save(jornada)

		const lida = await repository.findByClienteId(CLIENTE_ID)

		expect(lida).not.toBeNull()
		expect(lida?.estado).toBe(EstadoJornada.CPF_INFORMADO)
		expect(lida?.clienteId.value).toBe(CLIENTE_ID)
	})

	it('lê de volta pelo id', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		await repository.save(jornada)

		expect((await repository.findById(jornada.id.value))?.id.value).toBe(jornada.id.value)
	})

	it('preserva o estado avançado', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		jornada.serasaLiberou()
		jornada.documentoEnviado()
		jornada.faceConfirmada()
		jornada.rendaInformada(TipoRenda.FORMAL)
		jornada.registrarDocumentoDeRenda()
		await repository.save(jornada)

		const lida = await repository.findByClienteId(CLIENTE_ID)

		expect(lida?.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		expect(lida?.documentosEnviados).toBe(1)
	})

	it('atualiza em vez de duplicar', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		await repository.save(jornada)
		jornada.serasaLiberou()
		await repository.save(jornada)

		const lida = await repository.findByClienteId(CLIENTE_ID)

		expect(lida?.id.value).toBe(jornada.id.value)
		expect(lida?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('iniciarSeAusente grava a primeira e ignora a segunda do mesmo cliente', async () => {
		const primeira = Jornada.create({ clienteId: CLIENTE_ID })
		const segunda = Jornada.create({ clienteId: CLIENTE_ID })
		expect(await db.transaction(tx => repository.iniciarSeAusente(primeira, tx))).toBe(true)
		expect(await db.transaction(tx => repository.iniciarSeAusente(segunda, tx))).toBe(false)
		expect((await repository.findByClienteId(CLIENTE_ID))?.id.value).toBe(primeira.id.value)
	})

	it('iniciarSeAusente duas vezes na mesma transação: a segunda devolve false e a transação segue lendo', async () => {
		const primeira = Jornada.create({ clienteId: CLIENTE_ID })
		const resultado = await db.transaction(async tx => {
			const gravou = await repository.iniciarSeAusente(primeira, tx)
			const deNovo = await repository.iniciarSeAusente(Jornada.create({ clienteId: CLIENTE_ID }), tx)
			// no Postgres, uma violação de unicidade abortaria a transação e esta leitura falharia
			const lida = await repository.findByClienteId(CLIENTE_ID, tx)
			return { gravou, deNovo, lidaId: lida?.id.value }
		})
		expect(resultado).toEqual({ gravou: true, deNovo: false, lidaId: primeira.id.value })
	})

	it('iniciarSeAusente não aborta a transação de quem chama quando a jornada já existe', async () => {
		await repository.save(Jornada.create({ clienteId: CLIENTE_ID }))
		const depois = await db.transaction(async tx => {
			await repository.iniciarSeAusente(Jornada.create({ clienteId: CLIENTE_ID }), tx)
			// no Postgres, uma violação de unicidade abortaria a transação e este select falharia
			return repository.findByClienteId(CLIENTE_ID, tx)
		})
		expect(depois?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})
})
