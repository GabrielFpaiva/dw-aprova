import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { lead } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'

/**
 * A entidade já recusa recuperar sem motivo, e é ela que o app usa. O CHECK existe porque a
 * API fala com o banco pela service role: `UPDATE lead SET estado = 'RECUPERADO'` fora do
 * domínio não passa por `liberar()` nenhuma, e é exatamente assim que um rastro some.
 */
describe('CHECK de rastro do lead', () => {
	let testBed: TestBed
	let clientes: ClienteRepository
	let clienteId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [LEAD_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		clientes = testBed.resolve(ClienteRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()

		const cliente = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR_ID })
		await clientes.save(cliente)
		clienteId = cliente.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/**
	 * O Drizzle embrulha o erro do Postgres e pendura o original em `cause`, então
	 * `erro.constraint` na superfície é `undefined`. Sem percorrer a corrente, um erro
	 * qualquer — FK, NOT NULL — passaria por "o CHECK funcionou".
	 */
	function constraintViolada(erro: unknown): string | null {
		for (let atual: unknown = erro; typeof atual === 'object' && atual !== null; ) {
			const { constraint, cause } = atual as { constraint?: unknown; cause?: unknown }
			if (typeof constraint === 'string') return constraint
			if (cause === atual) break
			atual = cause
		}

		return null
	}

	const inserir = (valores: Partial<typeof lead.$inferInsert>) =>
		tryCatchAsync(() =>
			db.insert(lead).values({
				id: randomUUID(),
				clienteId,
				estado: EstadoLead.NOVO,
				...valores,
			}),
		)

	it('recusa RECUPERADO sem motivo, autor nem data', async () => {
		const { error } = await inserir({ estado: EstadoLead.RECUPERADO })

		expect(constraintViolada(error)).toBe('lead_recuperado_exige_rastro')
	})

	it('recusa RECUPERADO com motivo mas sem autor', async () => {
		const { error } = await inserir({
			estado: EstadoLead.RECUPERADO,
			motivoLiberacao: 'cliente trouxe comprovante novo',
			liberadoEm: new Date(),
		})

		expect(constraintViolada(error)).toBe('lead_recuperado_exige_rastro')
	})

	it('aceita RECUPERADO com o rastro completo', async () => {
		const { error } = await inserir({
			estado: EstadoLead.RECUPERADO,
			motivoLiberacao: 'cliente trouxe comprovante novo',
			liberadoPor: CORRETOR_ID,
			liberadoEm: new Date(),
		})

		expect(error).toBeNull()
	})

	/** Os outros estados não têm rastro para exigir: o CHECK não pode atrapalhar o caminho normal. */
	it('não atrapalha lead que nunca foi liberado', async () => {
		const { error } = await inserir({ estado: EstadoLead.CONTATO_PENDENTE })

		expect(error).toBeNull()
	})
})
