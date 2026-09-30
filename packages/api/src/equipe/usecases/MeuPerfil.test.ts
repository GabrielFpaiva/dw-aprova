import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { MeuPerfil } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { semearContaDeAcesso, TABELAS, TestBed } from '@test/support'

const como = (id: string, papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})

describe('MeuPerfil', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let meuPerfil: MeuPerfil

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
		meuPerfil = testBed.resolve(MeuPerfil)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('devolve nome, papel e situação de quem está chamando, sem papel exigido', async () => {
		const correspondente = await criar(Papel.CORRESPONDENTE, 'corresp')

		const perfil = await meuPerfil.execute({}, como(correspondente.id.value, Papel.CORRESPONDENTE))

		expect(perfil).toEqual({
			id: correspondente.id.value,
			nome: 'Pessoa corresp',
			email: correspondente.email,
			papel: Papel.CORRESPONDENTE,
			ativo: true,
		})
	})

	it('cada papel interno pode chamar por si mesmo', async () => {
		const admin = await criar(Papel.GERENTE, 'admin')

		const perfil = await meuPerfil.execute({}, como(admin.id.value, Papel.GERENTE))

		expect(perfil.papel).toBe(Papel.GERENTE)
	})

	it('o financeiro também se lê: é papel interno, ainda que fora do convite (task 68)', async () => {
		const financeiro = await criar(Papel.FINANCEIRO, 'financeiro')

		const perfil = await meuPerfil.execute({}, como(financeiro.id.value, Papel.FINANCEIRO))

		expect(perfil.papel).toBe(Papel.FINANCEIRO)
	})

	it('ignora qualquer entrada — só o usuário do contexto decide quem é "eu"', async () => {
		const eu = await criar(Papel.CORRETOR, 'eu')
		const outro = await criar(Papel.CORRETOR, 'outro')

		// biome-ignore lint/suspicious/noExplicitAny: prova que um `id` na entrada não desvia a consulta
		const perfil = await meuPerfil.execute({ id: outro.id.value } as any, como(eu.id.value, Papel.CORRETOR))

		expect(perfil.id).toBe(eu.id.value)
	})

	it('recusa quem o token aponta mas o banco não tem mais', async () => {
		const { error } = await tryCatchAsync(() => meuPerfil.execute({}, como(randomUUID(), Papel.CORRETOR)))

		expect((error as BaseError).code).toBe('USUARIO_NAO_ENCONTRADO')
	})
})
