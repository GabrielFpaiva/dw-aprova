import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, CORRETOR_ID, criarCliente, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { ClientePorCpf } from './ClientePorCpf'

/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

describe('hub · A14.1 cliente pelo CPF', () => {
	let bed: TestBed
	const ler = (cpf: string, ctx = gerente) => bed.resolve<ClientePorCpf>(ClientePorCpf).execute({ cpf }, ctx)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('acha o cliente pelo CPF, com ou sem máscara', async () => {
		const ana = await criarCliente({ cpf: '52998224725', nome: 'Ana Paula Santos' })

		expect(await ler('529.982.247-25')).toEqual({ id: ana.id })
		expect(await ler('52998224725')).toEqual({ id: ana.id })
	})

	it('CPF sem cadastro é CLIENTE_NAO_ENCONTRADO', async () => {
		const { error } = await tryCatchAsync(() => ler('52998224725'))
		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('CPF inválido é erro de entrada', async () => {
		const { error } = await tryCatchAsync(() => ler('111.111.111-11'))
		expect(error).toBeTruthy()
	})

	/** Quem sabe um CPF não pode descobrir se a pessoa é cliente: só o Gerente, como a A04. */
	it('só o Gerente consulta', async () => {
		const { error } = await tryCatchAsync(() => ler('52998224725', corretor))
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})
