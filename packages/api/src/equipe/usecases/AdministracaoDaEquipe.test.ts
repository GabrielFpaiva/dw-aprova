import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { DesativarUsuario, EditarPermissoes } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, semearContaDeAcesso, TABELAS, TestBed } from '@test/support'

const como = (id: string, papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})

describe('administração da equipe', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let desativar: DesativarUsuario
	let editar: EditarPermissoes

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
		desativar = testBed.resolve(DesativarUsuario)
		editar = testBed.resolve(EditarPermissoes)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o administrador desativa alguém da equipe', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		await desativar.execute({ id: corretor.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL))

		expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(false)
		expect((await eventosDe('desativar_usuario'))[0]).toMatchObject({
			entidadeId: corretor.id.value,
			dados: { ativo: false },
		})
	})

	it('e reativa', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		await desativar.execute({ id: corretor.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL))

		await desativar.execute({ id: corretor.id.value, ativo: true }, como(admin.id.value, Papel.ADMIN_GERAL))

		expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(true)
	})

	it('ninguém se desativa: o administrador ficaria trancado do lado de fora', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		await criar(Papel.ADMIN_GERAL, 'outro')

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: admin.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('NAO_PODE_DESATIVAR_A_SI_MESMO')
		expect((await usuarios.findById(admin.id.value))?.ativo).toBe(true)
	})

	/**
	 * Quando resta um administrador ativo, quem tenta desativá-lo é necessariamente ele
	 * mesmo — qualquer outro ator administrador seria um segundo ativo. Por isso a resposta
	 * aqui é `NAO_PODE_DESATIVAR_A_SI_MESMO`, e não `ULTIMO_ADMIN_GERAL`: as duas regras
	 * protegem o mesmo estado, e a de si mesmo é verificada primeiro.
	 */
	it('o último administrador ativo não consegue sair, e a equipe não fica sem administração', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const unico = await criar(Papel.ADMIN_GERAL, 'unico')
		await desativar.execute({ id: unico.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL))

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: admin.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('NAO_PODE_DESATIVAR_A_SI_MESMO')
		expect((await usuarios.findById(admin.id.value))?.ativo).toBe(true)
	})

	it('com dois administradores ativos, um deles pode ser desativado', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const outro = await criar(Papel.ADMIN_GERAL, 'outro')

		await desativar.execute({ id: outro.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL))

		expect((await usuarios.findById(outro.id.value))?.ativo).toBe(false)
	})

	it('rebaixar o último administrador geral tem o mesmo efeito, e a mesma recusa', async () => {
		const unico = await criar(Papel.ADMIN_GERAL, 'unico')

		const { error } = await tryCatchAsync(() =>
			editar.execute({ id: unico.id.value, papel: Papel.CORRETOR }, como(unico.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('ULTIMO_ADMIN_GERAL')
		expect((await usuarios.findById(unico.id.value))?.papel).toBe(Papel.ADMIN_GERAL)
	})

	it('troca o papel de quem não é o último administrador', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		await editar.execute(
			{ id: corretor.id.value, papel: Papel.CORRESPONDENTE },
			como(admin.id.value, Papel.ADMIN_GERAL),
		)

		expect((await usuarios.findById(corretor.id.value))?.papel).toBe(Papel.CORRESPONDENTE)
		expect((await eventosDe('editar_permissoes'))[0]).toMatchObject({
			entidadeId: corretor.id.value,
			autorId: admin.id.value,
			dados: { de: Papel.CORRETOR, para: Papel.CORRESPONDENTE },
		})
	})

	it('trocar de papel não devolve nem retira o código do corretor', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		const codigo = corretor.codigoCorretor?.value

		await editar.execute(
			{ id: corretor.id.value, papel: Papel.ADMIN_IMOVEIS },
			como(admin.id.value, Papel.ADMIN_GERAL),
		)

		expect((await usuarios.findById(corretor.id.value))?.codigoCorretor?.value).toBe(codigo)
	})

	it('recusa quem não existe', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: randomUUID(), ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('USUARIO_NAO_ENCONTRADO')
	})

	/** `ADMIN_IMOVEIS` cuida do estoque. Não é administrador de gente. */
	it('só o administrador geral administra pessoas', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const alvo = await criar(Papel.CORRETOR, 'alvo')

		for (const papel of [Papel.ADMIN_IMOVEIS, Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const negado = await tryCatchAsync(() =>
				editar.execute({ id: alvo.id.value, papel: Papel.CORRESPONDENTE }, como(admin.id.value, papel)),
			)
			expect((negado.error as BaseError).code).toBe('NAO_AUTORIZADO')

			const tambemNegado = await tryCatchAsync(() =>
				desativar.execute({ id: alvo.id.value, ativo: false }, como(admin.id.value, papel)),
			)
			expect((tambemNegado.error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})
})
