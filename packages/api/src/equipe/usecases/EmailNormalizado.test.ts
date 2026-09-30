import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { AceitarConvite, ConvidarUsuario } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { DADOS_DE_CORRETOR, TABELAS, TestBed } from '@test/support'

/**
 * O Supabase Auth guarda o e-mail em caixa baixa. Se a nossa tabela tratar
 * `Joao@dw.com` e `joao@dw.com` como endereços diferentes, as duas checagens prévias passam,
 * o convite é emitido — e o aceite falha para sempre com `EMAIL_JA_CADASTRADO`, vindo do
 * Auth, sobre um convite que nunca poderia ter existido.
 */
describe('e-mail é o mesmo em qualquer caixa', () => {
	let testBed: TestBed
	let convidar: ConvidarUsuario
	let aceitar: AceitarConvite
	let usuarios: UsuarioRepository
	let convites: ConviteRepository
	let admin: { usuario: AuthenticatedUser }

	beforeEach(async () => {
		testBed = await TestBed.create('mock', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		convidar = testBed.resolve(ConvidarUsuario)
		aceitar = testBed.resolve(AceitarConvite)
		usuarios = testBed.resolve(UsuarioRepository)
		convites = testBed.resolve(ConviteRepository)

		const a = Usuario.create({
			id: randomUUID(),
			nome: 'Admin',
			email: `admin-${randomUUID()}@dw.com`,
			papel: Papel.GERENTE,
		})
		await usuarios.insert(a)
		admin = { usuario: { id: a.id.value, email: a.email, papel: Papel.GERENTE } }
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('guarda o convite em caixa baixa', async () => {
		await convidar.execute(
			{ nome: 'X', email: 'Joao@DWimoveisJP.com.br', papel: Papel.CORRETOR, ...DADOS_DE_CORRETOR },
			admin,
		)

		expect(await convites.findPendentePorEmail('joao@dwimoveisjp.com.br')).not.toBeNull()
	})

	it('não emite dois convites pendentes para o mesmo endereço em caixas diferentes', async () => {
		await convidar.execute(
			{ nome: 'X', email: 'joao@dwimoveisjp.com.br', papel: Papel.CORRETOR, ...DADOS_DE_CORRETOR },
			admin,
		)

		const { error } = await tryCatchAsync(() =>
			convidar.execute(
				{ nome: 'X', email: 'JOAO@dwimoveisjp.com.br', papel: Papel.CORRETOR, ...DADOS_DE_CORRETOR },
				admin,
			),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CONVIDADO')
	})

	it('não convida quem já está na equipe com o endereço em outra caixa', async () => {
		const ja = Usuario.create({
			id: randomUUID(),
			nome: 'Já',
			email: 'maria@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
		})
		await usuarios.insert(ja)

		const { error } = await tryCatchAsync(() =>
			convidar.execute(
				{ nome: 'X', email: 'Maria@DWimoveisJP.com.br', papel: Papel.CORRETOR, ...DADOS_DE_CORRETOR },
				admin,
			),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CADASTRADO')
	})

	it('a pessoa criada no aceite fica com o e-mail em caixa baixa', async () => {
		const { token } = await convidar.execute(
			{ nome: 'X', email: 'Pedro@DWimoveisJP.com.br', papel: Papel.CORRETOR, ...DADOS_DE_CORRETOR },
			admin,
		)

		const { usuarioId } = await aceitar.execute({ token, senha: 'uma-senha-bem-comprida-1234' })

		expect((await usuarios.findById(usuarioId))?.email).toBe('pedro@dwimoveisjp.com.br')
	})
})
