import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@dispositivo/registry'
import { DispositivoDaEquipeRepository } from '@dispositivo/repositories'
import { Papel } from '@shared/auth'
import { SHARED_REGISTRY } from '@shared/registry'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { RegistrarDispositivoDaEquipe } from './RegistrarDispositivoDaEquipe'
import { RemoverDispositivoDaEquipe } from './RemoverDispositivoDaEquipe'

const TOKEN = 'fcm-token-do-aparelho-da-equipe'

const como = (id: string, papel: Papel): ExecutionContext => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})

describe('dispositivo da equipe', () => {
	let bed: TestBed
	let registrar: RegistrarDispositivoDaEquipe
	let remover: RemoverDispositivoDaEquipe
	let repositorio: DispositivoDaEquipeRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		registrar = bed.resolve(RegistrarDispositivoDaEquipe)
		remover = bed.resolve(RemoverDispositivoDaEquipe)
		repositorio = bed.resolve(DispositivoDaEquipeRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('guarda o aparelho de quem está na sessão, para cada papel do Hub', async () => {
		await registrar.execute({ token: 'a', plataforma: 'ANDROID' }, como(CORRETOR_ID, Papel.CORRETOR))
		await registrar.execute({ token: 'b', plataforma: 'IOS' }, como(ADMIN_ID, Papel.GERENTE))
		await registrar.execute({ token: 'c', plataforma: 'WEB' }, como(CORRESPONDENTE_ID, Papel.CORRESPONDENTE))

		expect((await repositorio.doUsuario(CORRETOR_ID)).map(d => d.token)).toEqual(['a'])
		expect((await repositorio.doUsuario(ADMIN_ID)).map(d => d.token)).toEqual(['b'])
		expect((await repositorio.doUsuario(CORRESPONDENTE_ID)).map(d => d.token)).toEqual(['c'])
	})

	it('o mesmo aparelho em outra conta passa a ser da conta nova', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'IOS' }, como(CORRETOR_ID, Papel.CORRETOR))
		await registrar.execute({ token: TOKEN, plataforma: 'IOS' }, como(OUTRO_CORRETOR, Papel.CORRETOR))

		expect(await repositorio.doUsuario(CORRETOR_ID)).toHaveLength(0)
		expect(await repositorio.doUsuario(OUTRO_CORRETOR)).toHaveLength(1)
	})

	it('a auditoria traz a plataforma e o reaproveitamento, e nunca o token', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'WEB' }, como(CORRETOR_ID, Papel.CORRETOR))
		await registrar.execute({ token: TOKEN, plataforma: 'WEB' }, como(CORRETOR_ID, Papel.CORRETOR))

		const eventos = await eventosDe('registrar_dispositivo_da_equipe')
		expect(eventos).toHaveLength(2)
		expect(eventos[0]?.dados).toEqual({ plataforma: 'WEB', reaproveitado: false, podados: 0 })
		expect(eventos[1]?.dados).toEqual({ plataforma: 'WEB', reaproveitado: true, podados: 0 })
		expect(JSON.stringify(eventos)).not.toContain(TOKEN)
	})

	it('mantém no máximo cinco aparelhos por usuário, descartando os mais antigos', async () => {
		for (let i = 1; i <= 7; i += 1) {
			await registrar.execute(
				{ token: `token-${i}`, plataforma: 'ANDROID' },
				como(CORRETOR_ID, Papel.CORRETOR),
			)
		}

		const tokens = (await repositorio.doUsuario(CORRETOR_ID)).map(d => d.token)
		expect(tokens).toHaveLength(5)
		expect(tokens).not.toContain('token-1')
		expect(tokens).toContain('token-7')
	})

	it('sem sessão (cliente do app ou anônimo) não registra', async () => {
		const { error } = await tryCatchAsync(() =>
			registrar.execute({ token: TOKEN, plataforma: 'ANDROID' }, { clienteId: 'qualquer' }),
		)

		expect((error as { code?: string })?.code).toBe('NAO_AUTENTICADO')
		expect(await repositorio.doUsuario(CORRETOR_ID)).toHaveLength(0)
	})

	it('remover apaga a linha e audita sem o token', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'ANDROID' }, como(CORRETOR_ID, Papel.CORRETOR))

		await remover.execute({ token: TOKEN }, como(CORRETOR_ID, Papel.CORRETOR))

		expect(await repositorio.doUsuario(CORRETOR_ID)).toHaveLength(0)
		const eventos = await eventosDe('remover_dispositivo_da_equipe')
		expect(eventos[0]?.dados).toEqual({ plataforma: 'ANDROID' })
		expect(JSON.stringify(eventos)).not.toContain(TOKEN)
	})

	it('remover token de outra pessoa responde NAO_ENCONTRADO e não apaga nada', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'ANDROID' }, como(CORRETOR_ID, Papel.CORRETOR))

		const { error } = await tryCatchAsync(() =>
			remover.execute({ token: TOKEN }, como(OUTRO_CORRETOR, Papel.CORRETOR)),
		)

		expect((error as { code?: string })?.code).toBe('DISPOSITIVO_NAO_ENCONTRADO')
		expect(await repositorio.doUsuario(CORRETOR_ID)).toHaveLength(1)
	})
})
