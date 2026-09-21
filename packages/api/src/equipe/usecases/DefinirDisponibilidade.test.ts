import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { DefinirDisponibilidade } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, semearContaDeAcesso, TABELAS, TestBed } from '@test/support'

const como = (id: string, papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})

describe('DefinirDisponibilidade', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let definir: DefinirDisponibilidade

	const criar = async (papel: Papel, sufixo: string): Promise<Usuario> => {
		const id = randomUUID()
		await semearContaDeAcesso(id)
		const pessoa = Usuario.create({
			id,
			nome: `Pessoa ${sufixo}`,
			email: `${sufixo}-${id.slice(0, 8)}@dwimoveisjp.com.br`,
			papel,
		})
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		usuarios = testBed.resolve(UsuarioRepository)
		definir = testBed.resolve(DefinirDisponibilidade)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o correspondente sai do rodízio no próprio registro', async () => {
		const eu = await criar(Papel.CORRESPONDENTE, 'eu')

		await definir.execute({ id: eu.id.value, disponivel: false }, como(eu.id.value, Papel.CORRESPONDENTE))

		expect((await usuarios.findById(eu.id.value))?.disponivel).toBe(false)
		expect((await eventosDe('definir_disponibilidade'))[0]).toMatchObject({
			entidadeId: eu.id.value,
			autorId: eu.id.value,
			dados: { disponivel: false },
		})
	})

	it('o correspondente não mexe na disponibilidade de outro', async () => {
		const eu = await criar(Papel.CORRESPONDENTE, 'eu')
		const outro = await criar(Papel.CORRESPONDENTE, 'outro')

		const { error } = await tryCatchAsync(() =>
			definir.execute({ id: outro.id.value, disponivel: false }, como(eu.id.value, Papel.CORRESPONDENTE)),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		expect((await usuarios.findById(outro.id.value))?.disponivel).toBe(true)
	})

	it('o administrador geral mexe na de qualquer um', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const correspondente = await criar(Papel.CORRESPONDENTE, 'corresp')

		await definir.execute(
			{ id: correspondente.id.value, disponivel: false },
			como(admin.id.value, Papel.ADMIN_GERAL),
		)

		expect((await usuarios.findById(correspondente.id.value))?.disponivel).toBe(false)
	})

	it('disponibilidade de quem não é correspondente é recusada, não ignorada', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		const { error } = await tryCatchAsync(() =>
			definir.execute({ id: corretor.id.value, disponivel: false }, como(admin.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('DISPONIBILIDADE_NAO_SE_APLICA')
	})

	it('o corretor não mexe na disponibilidade de ninguém', async () => {
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		const correspondente = await criar(Papel.CORRESPONDENTE, 'corresp')

		const { error } = await tryCatchAsync(() =>
			definir.execute(
				{ id: correspondente.id.value, disponivel: false },
				como(corretor.id.value, Papel.CORRETOR),
			),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('recusa quem não existe', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')

		const { error } = await tryCatchAsync(() =>
			definir.execute({ id: randomUUID(), disponivel: false }, como(admin.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('USUARIO_NAO_ENCONTRADO')
	})
})
