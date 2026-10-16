import { describe, expect, it } from 'bun:test'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { MockJornadaRepository } from './MockJornadaRepository'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

const salva = async () => {
	const repo = new MockJornadaRepository()
	const jornada = Jornada.create({ clienteId: CLIENTE_ID })
	await repo.save(jornada)
	return { repo, jornada }
}

// O mock guardava o objeto vivo, então uma mutação sem `save()` aparecia na leitura
// seguinte. Ele afirmava uma persistência que o Drizzle não daria, e todo teste de usecase
// que dependesse disso passava por acidente.
describe('MockJornadaRepository', () => {
	it('não enxerga mutação que não foi salva', async () => {
		const { repo, jornada } = await salva()

		jornada.serasaLiberou()

		const lido = await repo.findById(jornada.id.value)
		expect(lido?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})

	it('não deixa quem leu mutar o que está guardado', async () => {
		const { repo, jornada } = await salva()

		const lido = await repo.findById(jornada.id.value)
		lido?.serasaLiberou()

		const relido = await repo.findById(jornada.id.value)
		expect(relido?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})

	it('busca por cliente também devolve cópia', async () => {
		const { repo } = await salva()

		const lido = await repo.findByClienteId(CLIENTE_ID)
		lido?.serasaLiberou()

		const relido = await repo.findByClienteId(CLIENTE_ID)
		expect(relido?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})

	it('enxerga a mutação depois do save', async () => {
		const { repo, jornada } = await salva()

		jornada.serasaLiberou()
		await repo.save(jornada)

		const lido = await repo.findById(jornada.id.value)
		expect(lido?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('devolve null para id que não existe', async () => {
		const { repo } = await salva()
		expect(await repo.findById('0f0a1b2c-3d4e-4f60-8a91-b2c3d4e5f607')).toBeNull()
	})

	it('iniciarSeAusente grava só a primeira jornada do cliente', async () => {
		const repo = new MockJornadaRepository()
		const primeira = Jornada.create({ clienteId: CLIENTE_ID })
		expect(await repo.iniciarSeAusente(primeira)).toBe(true)
		expect(await repo.iniciarSeAusente(Jornada.create({ clienteId: CLIENTE_ID }))).toBe(false)
		expect((await repo.findByClienteId(CLIENTE_ID))?.id.value).toBe(primeira.id.value)
	})
})
