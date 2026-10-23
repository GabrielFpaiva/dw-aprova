import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { ZodError } from 'zod'
import { DeclararRenda } from './DeclararRenda'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

describe('DeclararRenda', () => {
	let bed: TestBed
	let usecase: DeclararRenda
	let clientes: ClienteRepository
	let clienteId: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usecase = bed.resolve(DeclararRenda)
		clientes = bed.resolve<ClienteRepository>(ClienteRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		clienteId = (await criarCliente({ corretorId: CORRETOR_ID, cpf: '52998224725' })).id
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('o corretor da carteira declara, e a auditoria guarda de e para', async () => {
		const saida = await usecase.execute(
			{ id: clienteId, tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 },
			corretor,
		)

		expect(saida.renda).toEqual({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 })
		expect((await clientes.findById(clienteId))?.renda?.tipo).toBe(TipoRenda.FORMAL)
		expect((await eventosDe('declarar_renda'))[0]).toMatchObject({
			entidade: 'cliente',
			entidadeId: clienteId,
			clienteId,
			dados: { de: null, para: { tipo: 'FORMAL', valorMensalCentavos: 250000 } },
		})
	})

	it('trocar a renda guarda a anterior em de', async () => {
		await usecase.execute({ id: clienteId, tipo: TipoRenda.FORMAL }, corretor)
		await usecase.execute({ id: clienteId, tipo: TipoRenda.INFORMAL, valorMensalCentavos: 150000 }, corretor)

		const [, troca] = await eventosDe('declarar_renda')
		expect(troca?.dados).toEqual({
			de: { tipo: 'FORMAL', valorMensalCentavos: null },
			para: { tipo: 'INFORMAL', valorMensalCentavos: 150000 },
		})
	})

	it('corretor de outra carteira recebe CLIENTE_NAO_ENCONTRADO, e nada muda', async () => {
		const { error } = await tryCatchAsync(() =>
			usecase.execute({ id: clienteId, tipo: TipoRenda.FORMAL }, outroCorretor),
		)
		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
		expect((await clientes.findById(clienteId))?.renda).toBeNull()
	})

	/**
	 * Review da varredura do corretor: a coluna `renda_valor_centavos` é inteiro de 32 bits, e o valor
	 * acima dele passava pelo schema e estourava no banco com um 500. A B09 recusa antes; a API também.
	 */
	it('valor acima do que a coluna guarda é entrada inválida, não um 500 do banco', async () => {
		const { error } = await tryCatchAsync(() =>
			usecase.execute(
				{ id: clienteId, tipo: TipoRenda.FORMAL, valorMensalCentavos: 2_147_483_648 },
				corretor,
			),
		)

		expect(error).toBeInstanceOf(ZodError)
		expect((await clientes.findById(clienteId))?.renda).toBeNull()
	})

	/** #343 (gerente opera como corretor): o Gerente declara a renda do cliente de outra carteira; o correspondente segue de fora. */
	it('o Gerente declara a renda do cliente de outra carteira, e o correspondente é recusado', async () => {
		await usecase.execute({ id: clienteId, tipo: TipoRenda.FORMAL }, gerente)
		expect((await clientes.findById(clienteId))?.renda?.tipo).toBe(TipoRenda.FORMAL)

		const { error } = await tryCatchAsync(() =>
			usecase.execute(
				{ id: clienteId, tipo: TipoRenda.INFORMAL, valorMensalCentavos: 150000 },
				{ usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } },
			),
		)
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		expect((await clientes.findById(clienteId))?.renda?.tipo).toBe(TipoRenda.FORMAL)
	})
})
