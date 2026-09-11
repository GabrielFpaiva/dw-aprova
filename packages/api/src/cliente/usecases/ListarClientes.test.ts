import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { LIMITE_MAXIMO, LIMITE_PADRAO } from '@shared/objects'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ZodError } from 'zod'
import { ListarClientes } from './ListarClientes'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'pessoa@dwimoveisjp.com.br', papel },
})

describe('ListarClientes', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let listarClientes: ListarClientes

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
		listarClientes = testBed.resolve(ListarClientes)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await repository.save(Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID }))
		await repository.save(Cliente.create({ cpf: CPF_B, corretorId: OUTRO_CORRETOR }))
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o administrador geral vê todos', async () => {
		const { clientes } = await listarClientes.execute({}, como(Papel.ADMIN_GERAL))

		expect(clientes).toHaveLength(2)
	})

	it('o corretor vê só a própria carteira', async () => {
		const { clientes } = await listarClientes.execute({}, como(Papel.CORRETOR))

		expect(clientes).toHaveLength(1)
		expect(clientes[0]?.cpf).toBe(CPF_A)
	})

	/** Sem paginar, o Hub recebe a primeira página — nunca a tabela. */
	it('aplica o limite padrão quando ninguém pede página', async () => {
		const { limite, offset } = await listarClientes.execute({}, como(Papel.ADMIN_GERAL))

		expect(limite).toBe(LIMITE_PADRAO)
		expect(offset).toBe(0)
	})

	it('respeita o limite pedido e devolve a página junto', async () => {
		const saida = await listarClientes.execute({ limite: 1 }, como(Papel.ADMIN_GERAL))

		expect(saida.clientes).toHaveLength(1)
		expect(saida.limite).toBe(1)
	})

	/** A query string entrega número como texto; sem `coerce` isto seria 400. */
	it('aceita limite e offset como texto, que é como chegam na query', async () => {
		const saida = await listarClientes.execute({ limite: '1', offset: '1' }, como(Papel.ADMIN_GERAL))

		expect(saida.clientes).toHaveLength(1)
		expect(saida.offset).toBe(1)
	})

	/** O teto é do schema, então quem pede mais leva 400 — não a tabela inteira. */
	it('recusa limite acima do teto em vez de devolver a tabela', async () => {
		const { error } = await tryCatchAsync(() =>
			listarClientes.execute({ limite: LIMITE_MAXIMO + 1 }, como(Papel.ADMIN_GERAL)),
		)

		expect(error).toBeInstanceOf(ZodError)
	})

	/**
	 * Agora é vazio por não haver negociação atribuída a ele, e não por regra de papel: o
	 * correspondente alcança cliente, mas só os das negociações que são dele. O alcance com
	 * atribuição de verdade está provado em `ClienteRepository.test.ts` e `ObterCliente.test.ts`.
	 */
	it('o correspondente vê vazio enquanto nada lhe foi atribuído', async () => {
		const { clientes } = await listarClientes.execute({}, como(Papel.CORRESPONDENTE))

		expect(clientes).toEqual([])
	})

	it('o administrador de imóveis é barrado antes de chegar ao domínio', async () => {
		const { error } = await tryCatchAsync(() => listarClientes.execute({}, como(Papel.ADMIN_IMOVEIS)))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('sem sessão não passa', async () => {
		const { error } = await tryCatchAsync(() => listarClientes.execute({}, {}))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})
