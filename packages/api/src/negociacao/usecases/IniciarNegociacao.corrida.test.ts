import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { IniciarNegociacao } from './IniciarNegociacao'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

describe('IniciarNegociacao · corrida', () => {
	let testBed: TestBed
	let usecase: IniciarNegociacao
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
				JORNADA_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = testBed.resolve(IniciarNegociacao)
		interesses = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE, { numero: '101' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** Dois clientes diferentes querendo a mesma unidade, prontos para fechar. */
	const pronto = async (clienteId: string) => {
		const interesse = Interesse.criar({ clienteId, unidadeId: UNIDADE, corretorId: CORRETOR_ID })
		interesse.avancar()
		interesse.avancar()
		interesse.avancar()
		if (interesse.estado !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
			throw new Error('cenário inválido: o interesse não chegou em UNIDADE_ESCOLHIDA')
		}
		await interesses.save(interesse)
		return interesse.id.value
	}

	it('duas requisições simultâneas na mesma unidade: uma vence, a outra recebe erro de negócio', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const primeiro = await pronto(CLIENTE_ID)
		const segundo = await pronto(outroCliente)

		const resultados = await Promise.allSettled([
			usecase.execute({ interesseId: primeiro }, corretor),
			usecase.execute({ interesseId: segundo }, corretor),
		])

		const ganhou = resultados.filter(r => r.status === 'fulfilled')
		const perdeu = resultados.filter(r => r.status === 'rejected')

		expect(ganhou).toHaveLength(1)
		expect(perdeu).toHaveLength(1)

		/**
		 * O que importa é ser erro de negócio, e não 500: tanto o índice único quanto o
		 * compare-and-set do estoque são desfechos legítimos desta corrida, e qual dos dois
		 * chega primeiro depende do escalonamento do Postgres.
		 */
		const codigo = ((perdeu[0] as PromiseRejectedResult).reason as BaseError).code
		expect(['UNIDADE_JA_EM_NEGOCIACAO', 'UNIDADE_INDISPONIVEL']).toContain(codigo)
	})
})
