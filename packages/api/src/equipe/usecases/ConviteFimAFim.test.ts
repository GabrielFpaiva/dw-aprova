import { afterAll, beforeEach, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { AceitarConvite, ConvidarUsuario } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { SHARED_REGISTRY } from '@shared/registry'
import { DADOS_DE_CORRETOR, eventosDe, semearContaDeAcesso, soCom, TABELAS, TestBed } from '@test/support'

const SENHA = 'uma-senha-bem-comprida-1234'
const supabase = await soCom(['Supabase local', 'schema auth'], import.meta.path)

/**
 * O caminho inteiro contra os serviços de verdade: Postgres e o Auth do `supabase start`.
 *
 * Os testes por usecase rodam contra mocks, o que prova a regra e não prova o encaixe — e é
 * o encaixe que quebra aqui, porque `usuario.id` referencia `auth.users(id)`. Uma conta que
 * não nasce, ou nasce com id diferente do que a linha usa, derruba o aceite com violação de
 * chave estrangeira, e nenhum teste com mock veria isso.
 *
 * E-mail aleatório porque `auth.users` não entra no `reset()`: a conta sobrevive à suíte.
 */
supabase.describe('convite de ponta a ponta', () => {
	let testBed: TestBed
	let convidar: ConvidarUsuario
	let aceitar: AceitarConvite
	let usuarios: UsuarioRepository
	let convites: ConviteRepository
	let admin: { usuario: AuthenticatedUser }

	beforeEach(async () => {
		testBed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		convidar = testBed.resolve(ConvidarUsuario)
		aceitar = testBed.resolve(AceitarConvite)
		usuarios = testBed.resolve(UsuarioRepository)
		convites = testBed.resolve(ConviteRepository)

		const adminId = await semearContaDeAcesso(randomUUID())
		admin = { usuario: { id: adminId, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE } }
		await usuarios.insert(
			(await import('@equipe/entities')).Usuario.create({
				id: adminId,
				nome: 'Admin',
				email: `admin-${adminId.slice(0, 8)}@dwimoveisjp.com.br`,
				papel: Papel.GERENTE,
			}),
		)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('convidar e aceitar cria a conta no Auth e a pessoa na equipe, com o código do corretor', async () => {
		const email = `corretor-${randomUUID()}@dwimoveisjp.com.br`

		const { token } = await convidar.execute({ nome: 'Novato', email, papel: Papel.CORRETOR }, admin)
		const { usuarioId, papel } = await aceitar.execute({ token, senha: SENHA, ...DADOS_DE_CORRETOR })

		expect(papel).toBe(Papel.CORRETOR)

		const criado = await usuarios.findById(usuarioId)
		expect(criado?.email).toBe(email)
		expect(criado?.ativo).toBe(true)
		expect(criado?.codigoCorretor?.value).toMatch(/^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$/)

		/** O id da linha é o id da conta: sem isso a FK para `auth.users` não teria passado. */
		const { db } = await import('@shared/db/drizzle')
		const { sql } = await import('drizzle-orm')
		const conta = await db.execute(sql`select id from auth.users where id = ${usuarioId}`)
		expect(conta.rows).toHaveLength(1)

		/** E o convite foi invalidado na mesma transação. */
		expect(await convites.findPendentePorEmail(email)).toBeNull()
	})

	/**
	 * O aceite não tem sessão: quem age é a pessoa que nasce nele. O autor é ela, com nome e
	 * papel lidos na mesma transação que a criou — e nem senha nem token vão para a auditoria.
	 */
	it('o aceite é auditado em nome de quem aceitou', async () => {
		const email = `corretor-${randomUUID()}@dwimoveisjp.com.br`
		const { token } = await convidar.execute({ nome: 'Novato', email, papel: Papel.CORRETOR }, admin)
		const { usuarioId } = await aceitar.execute({ token, senha: SENHA, ...DADOS_DE_CORRETOR })

		const [evento] = await eventosDe('aceitar_convite')
		expect(evento).toMatchObject({
			autorTipo: 'USUARIO',
			autorId: usuarioId,
			autorNome: 'Novato',
			autorPapel: Papel.CORRETOR,
			entidadeId: usuarioId,
			dados: { papel: Papel.CORRETOR },
		})
		expect(JSON.stringify(evento)).not.toContain(SENHA)
		expect(JSON.stringify(evento)).not.toContain(token)
	})

	it('o código do corretor é único no banco entre dois corretores', async () => {
		const primeiro = `a-${randomUUID()}@dwimoveisjp.com.br`
		const segundo = `b-${randomUUID()}@dwimoveisjp.com.br`

		const a = await convidar.execute({ nome: 'A', email: primeiro, papel: Papel.CORRETOR }, admin)
		const b = await convidar.execute({ nome: 'B', email: segundo, papel: Papel.CORRETOR }, admin)

		const umId = (await aceitar.execute({ token: a.token, senha: SENHA, ...DADOS_DE_CORRETOR })).usuarioId
		const outroId = (await aceitar.execute({ token: b.token, senha: SENHA, ...DADOS_DE_CORRETOR })).usuarioId

		const um = await usuarios.findById(umId)
		const outro = await usuarios.findById(outroId)

		expect(um?.codigoCorretor?.value).not.toBe(outro?.codigoCorretor?.value)
	})

	it('o correspondente não ganha código, e entra no rodízio', async () => {
		const email = `corresp-${randomUUID()}@dwimoveisjp.com.br`

		const { token } = await convidar.execute(
			{ nome: 'Correspondente', email, papel: Papel.CORRESPONDENTE },
			admin,
		)
		const { usuarioId } = await aceitar.execute({ token, senha: SENHA, whatsapp: '83988887777' })

		const criado = await usuarios.findById(usuarioId)
		expect(criado?.whatsapp).toBe('83988887777')
		expect(criado?.codigoCorretor).toBeNull()
		expect(criado?.disponivel).toBe(true)
		expect((await usuarios.findCorrespondentesDisponiveis()).map(p => p.id.value)).toContain(usuarioId)
	})
})
