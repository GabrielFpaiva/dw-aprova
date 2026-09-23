import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY } from '@dispositivo/registry'
import { DispositivoRepository } from '@dispositivo/repositories'
import { db } from '@shared/db/drizzle'
import { dispositivo } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { eq } from 'drizzle-orm'
import { RegistrarDispositivo } from './RegistrarDispositivo'
import { RemoverDispositivo } from './RemoverDispositivo'

const OUTRO_CLIENTE = '6b2d8e40-1f3c-4a97-8b52-7d0c9e1a4f38'
const TOKEN = 'fcm-token-do-aparelho-do-cliente'

describe('dispositivo do cliente', () => {
	let bed: TestBed
	let registrar: RegistrarDispositivo
	let remover: RemoverDispositivo
	let repositorio: DispositivoRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		registrar = bed.resolve(RegistrarDispositivo)
		remover = bed.resolve(RemoverDispositivo)
		repositorio = bed.resolve(DispositivoRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		await semearCliente(OUTRO_CLIENTE, '11144477735')
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('guarda o aparelho do cliente que está no token, não o do corpo', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'ANDROID' }, { clienteId: CLIENTE_ID })

		const guardados = await repositorio.doCliente(CLIENTE_ID)
		expect(guardados).toHaveLength(1)
		expect(guardados[0]?.token).toBe(TOKEN)
		expect(guardados[0]?.plataforma).toBe('ANDROID')
	})

	it('registrar o mesmo token de novo não cria linha nova', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'ANDROID' }, { clienteId: CLIENTE_ID })
		await registrar.execute({ token: TOKEN, plataforma: 'ANDROID' }, { clienteId: CLIENTE_ID })

		expect(await repositorio.doCliente(CLIENTE_ID)).toHaveLength(1)
	})

	/**
	 * O caso que a unicidade do token existe para impedir: alguém entra na conta no aparelho de
	 * outra pessoa. Sem o reaponte, o aviso da visita do primeiro continuaria chegando ali.
	 */
	it('o mesmo aparelho em outra conta passa a ser da conta nova, e some da antiga', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'IOS' }, { clienteId: CLIENTE_ID })
		await registrar.execute({ token: TOKEN, plataforma: 'IOS' }, { clienteId: OUTRO_CLIENTE })

		expect(await repositorio.doCliente(CLIENTE_ID)).toHaveLength(0)
		expect(await repositorio.doCliente(OUTRO_CLIENTE)).toHaveLength(1)

		const linhas = await db.select().from(dispositivo).where(eq(dispositivo.token, TOKEN))
		expect(linhas).toHaveLength(1)
	})

	it('a auditoria registra a plataforma e o reaproveitamento, e nunca o token', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'WEB' }, { clienteId: CLIENTE_ID })
		await registrar.execute({ token: TOKEN, plataforma: 'WEB' }, { clienteId: CLIENTE_ID })

		const eventos = await eventosDe('registrar_dispositivo')
		expect(eventos).toHaveLength(2)
		expect(eventos[0]?.dados).toEqual({ plataforma: 'WEB', reaproveitado: false, podados: 0 })
		expect(eventos[1]?.dados).toEqual({ plataforma: 'WEB', reaproveitado: true, podados: 0 })
		expect(JSON.stringify(eventos)).not.toContain(TOKEN)
	})

	it('remover apaga a linha', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'ANDROID' }, { clienteId: CLIENTE_ID })

		await remover.execute({ token: TOKEN }, { clienteId: CLIENTE_ID })

		expect(await repositorio.doCliente(CLIENTE_ID)).toHaveLength(0)
	})

	it('remover token de outra pessoa responde NAO_ENCONTRADO, e não apaga nada', async () => {
		await registrar.execute({ token: TOKEN, plataforma: 'ANDROID' }, { clienteId: CLIENTE_ID })

		const { error } = await tryCatchAsync(() =>
			remover.execute({ token: TOKEN }, { clienteId: OUTRO_CLIENTE }),
		)

		expect((error as { code?: string })?.code).toBe('DISPOSITIVO_NAO_ENCONTRADO')
		expect(await repositorio.doCliente(CLIENTE_ID)).toHaveLength(1)
	})

	/**
	 * `POST /dispositivos` aceita qualquer string como token e não tem limite de chamadas. Sem
	 * teto, um token de cliente encheria a tabela e cada linha viraria uma chamada ao FCM em todo
	 * aviso daquela pessoa.
	 */
	it('mantém no máximo cinco aparelhos, descartando os mais antigos', async () => {
		for (let i = 1; i <= 7; i += 1) {
			await registrar.execute({ token: `token-${i}`, plataforma: 'ANDROID' }, { clienteId: CLIENTE_ID })
		}

		const guardados = await repositorio.doCliente(CLIENTE_ID)
		expect(guardados).toHaveLength(5)
		expect(guardados.map(d => d.token)).not.toContain('token-1')
		expect(guardados.map(d => d.token)).toContain('token-7')
	})

	it('a poda aparece na auditoria', async () => {
		for (let i = 1; i <= 6; i += 1) {
			await registrar.execute({ token: `token-${i}`, plataforma: 'ANDROID' }, { clienteId: CLIENTE_ID })
		}

		const eventos = await eventosDe('registrar_dispositivo')
		expect(eventos.at(-1)?.dados).toMatchObject({ podados: 1 })
		expect(eventos.at(0)?.dados).toMatchObject({ podados: 0 })
	})

	it('sem token de cliente não registra', async () => {
		const { error } = await tryCatchAsync(() =>
			registrar.execute({ token: randomUUID(), plataforma: 'ANDROID' }, { sistema: true }),
		)

		expect((error as { code?: string })?.code).toBe('NAO_AUTENTICADO')
	})
})
