import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { empreendimento } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	eventosDe,
	semearCliente,
	semearCorretores,
	TABELAS,
	truncar,
} from '@test/support'
import { z } from 'zod'
import type { ExecutionContext } from './ExecutionContext'
import { Handler } from './Handler'

const Input = z.object({})
const Output = z.object({ id: z.string() })

async function gravarAcao(ctx: ExecutionContext): Promise<string> {
	const id = randomUUID()
	await (ctx.tx ?? db).insert(empreendimento).values({
		id,
		nome: 'Residencial Teste',
		endereco: {
			logradouro: 'Rua A',
			numero: '1',
			bairro: 'B',
			cidade: 'João Pessoa',
			uf: 'PB',
			cep: '58000000',
		},
		descricao: 'd',
		caracteristicas: [],
		galeria: [],
	})
	return id
}

/** Uma rotina: só o agendador chama. Audita com `clienteId`, que num usecase público viraria autor CLIENTE. */
class Rotina extends Handler<typeof Input, typeof Output> {
	readonly name = 'liberar_continuacao'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = Input
	readonly outputSchema = Output

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const id = await gravarAcao({ ...ctx, tx })
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: id,
				clienteId: CLIENTE_ID,
				dados: { motivo: 'rotina' },
			})
			return { id }
		})
	}
}

/** Um usecase comum do Hub. */
class Comum extends Handler<typeof Input, typeof Output> {
	readonly name = 'hub_teste'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = Input
	readonly outputSchema = Output

	protected async handle(): Promise<this['output']> {
		return { id: 'ok' }
	}
}

const corretor: ExecutionContext = {
	usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.ADMIN_GERAL },
}

describe('Handler · contexto de sistema', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCorretores()
		await semearCliente()
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('rotina sem o contexto de sistema é recusada', async () => {
		const { error } = await tryCatchAsync(() => new Rotina().execute({}, {}))
		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('rotina não é botão: nem o administrador geral a executa pela sessão', async () => {
		const { error } = await tryCatchAsync(() => new Rotina().execute({}, corretor))
		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('com o contexto de sistema executa, e o evento sai com autor SISTEMA', async () => {
		await new Rotina().execute({}, { sistema: true })

		const [evento] = await eventosDe('liberar_continuacao')
		expect(evento?.autorTipo).toBe('SISTEMA')
		expect(evento?.autorId).toBeNull()
		expect(evento?.clienteId).toBe(CLIENTE_ID)
	})

	it('o contexto de sistema não abre usecase comum', async () => {
		const { error } = await tryCatchAsync(() => new Comum().execute({}, { sistema: true }))
		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})
