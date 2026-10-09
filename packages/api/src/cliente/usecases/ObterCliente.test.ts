import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { EstadoCivil } from '@cliente/enums'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CORRETOR_ID,
	OUTRO_CORRETOR,
	semearContaDeAcesso,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { ObterCliente } from './ObterCliente'

const CPF_A = '52998224725'
const CORRESPONDENTE_ID = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'pessoa@dwimoveisjp.com.br', papel },
})

describe('ObterCliente', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let obterCliente: ObterCliente
	let clienteId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, INTERESSE_REGISTRY, NEGOCIACAO_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
		obterCliente = testBed.resolve(ObterCliente)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await repository.save(cliente)
		clienteId = cliente.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('devolve o cliente da própria carteira', async () => {
		const cliente = await obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR))

		expect(cliente.cpf).toBe(CPF_A)
	})

	it('devolve o estado civil declarado, e nulo para quem não declarou (task 57)', async () => {
		expect((await obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR))).estadoCivil).toBeNull()

		const cliente = await repository.findById(clienteId)
		cliente?.declararEstadoCivil(EstadoCivil.DIVORCIADO)
		await repository.save(cliente as Cliente)
		expect((await obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR))).estadoCivil).toBe(
			EstadoCivil.DIVORCIADO,
		)
	})

	it('devolve a resposta do primeiro imóvel, e nulo para quem não respondeu (task 84)', async () => {
		expect((await obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR))).primeiroImovel).toBeNull()

		const cliente = await repository.findById(clienteId)
		cliente?.declararPrimeiroImovel(false)
		await repository.save(cliente as Cliente)
		expect((await obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR))).primeiroImovel).toBe(false)
	})

	it('o Gerente alcança qualquer um', async () => {
		const cliente = await obterCliente.execute({ id: clienteId }, como(Papel.GERENTE))

		expect(cliente.id).toBe(clienteId)
	})

	it('o corretor não alcança carteira alheia, e o erro não revela que o cliente existe', async () => {
		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR, OUTRO_CORRETOR)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	/** O correspondente precisa existir em `usuario`, e a conta em `auth.users` antes dele. */
	const semearCorrespondente = async () => {
		await semearContaDeAcesso(CORRESPONDENTE_ID)
		await db.insert(usuario).values({
			id: CORRESPONDENTE_ID,
			nome: 'Correspondente',
			email: 'correspondente@dwimoveisjp.com.br',
			papel: Papel.CORRESPONDENTE,
		})
	}

	/** Uma negociação ativa daquele cliente, atribuída (ou não) ao correspondente. */
	const negociacaoDoCliente = async (correspondenteId: string | null) => {
		const unidadeId = await semearUnidade('5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92', { numero: '101' })
		const interesses = testBed.resolve<InteresseRepository>(InteresseRepository)
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)

		const negociacoes = testBed.resolve<NegociacaoRepository>(NegociacaoRepository)
		await negociacoes.save(
			Negociacao.criar({
				clienteId,
				unidadeId,
				corretorId: CORRETOR_ID,
				interesseId: interesse.id.value,
				correspondenteId,
			}),
		)
	}

	it('o correspondente alcança o cliente da negociação atribuída a ele', async () => {
		await semearCorrespondente()
		await negociacaoDoCliente(CORRESPONDENTE_ID)

		const cliente = await obterCliente.execute(
			{ id: clienteId },
			como(Papel.CORRESPONDENTE, CORRESPONDENTE_ID),
		)

		expect(cliente.id).toBe(clienteId)
	})

	/**
	 * O papel passa pela autorização do `Handler` e mesmo assim não lê: o alcance é da
	 * atribuição, não do cargo. Antes da `Negociacao` este caso era "o correspondente não
	 * alcança ninguém" — agora é "não alcança quem não lhe foi atribuído".
	 */
	it('o correspondente não alcança cliente que não lhe foi atribuído', async () => {
		await semearCorrespondente()
		await negociacaoDoCliente(null)

		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: clienteId }, como(Papel.CORRESPONDENTE, CORRESPONDENTE_ID)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('id que não existe dá o mesmo erro', async () => {
		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: '00000000-0000-4000-8000-000000000000' }, como(Papel.GERENTE)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})
})
