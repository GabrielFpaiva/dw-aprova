import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { DefinirDisponibilidade, DesativarUsuario } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { TABELAS, TestBed } from '@test/support'

/**
 * `false` chega como a string `'false'` sempre que a requisição o traz na query string — e o
 * `Router` dá precedência à query sobre o corpo. Um schema que aceite isso como verdadeiro
 * faz `PATCH /equipe/:id/ativo?ativo=false` **reativar** quem se pediu para desativar, e
 * responder 200 dizendo que deu certo.
 */
describe('booleano que chega como texto', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let desativar: DesativarUsuario
	let definir: DefinirDisponibilidade
	let admin: AuthenticatedUser
	let alvo: Usuario

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		desativar = testBed.resolve(DesativarUsuario)
		definir = testBed.resolve(DefinirDisponibilidade)

		const admins = Usuario.create({
			id: randomUUID(),
			nome: 'Admin',
			email: `a-${randomUUID()}@dw.com`,
			papel: Papel.ADMIN_GERAL,
		})
		await usuarios.insert(admins)
		admin = { id: admins.id.value, email: admins.email, papel: Papel.ADMIN_GERAL }

		alvo = Usuario.create({
			id: randomUUID(),
			nome: 'Alvo',
			email: `b-${randomUUID()}@dw.com`,
			papel: Papel.CORRESPONDENTE,
		})
		await usuarios.insert(alvo)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it("'false' desativa, e nunca reativa", async () => {
		const { ativo } = await desativar.execute({ id: alvo.id.value, ativo: 'false' }, { usuario: admin })

		expect(ativo).toBe(false)
		expect((await usuarios.findById(alvo.id.value))?.ativo).toBe(false)
	})

	it("'true' reativa", async () => {
		await desativar.execute({ id: alvo.id.value, ativo: false }, { usuario: admin })

		const { ativo } = await desativar.execute({ id: alvo.id.value, ativo: 'true' }, { usuario: admin })

		expect(ativo).toBe(true)
	})

	it("'false' tira do rodízio, e nunca coloca de volta", async () => {
		const { disponivel } = await definir.execute(
			{ id: alvo.id.value, disponivel: 'false' },
			{ usuario: admin },
		)

		expect(disponivel).toBe(false)
		expect((await usuarios.findById(alvo.id.value))?.disponivel).toBe(false)
	})

	it("'0' também é falso, que é como um formulário manda o desligado", async () => {
		const { disponivel } = await definir.execute({ id: alvo.id.value, disponivel: '0' }, { usuario: admin })

		expect(disponivel).toBe(false)
	})
})
