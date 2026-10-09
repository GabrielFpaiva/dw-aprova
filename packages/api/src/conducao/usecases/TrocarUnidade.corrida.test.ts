import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CONDUCAO_REGISTRY } from '@conducao/registry'
import { EstadoUnidade } from '@estoque/enums'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { INSTANCE_REGISTRY as FOLLOWUP_REGISTRY } from '@followup/registry'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { INSTANCE_REGISTRY as SOLICITACAO_REGISTRY } from '@solicitacao/registry'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { TrocarUnidade } from './TrocarUnidade'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

/**
 * A corrida que era do pré-bloqueio em `AbrirSolicitacao.corrida.test.ts`, agora na troca direta:
 * duas negociações querem a mesma unidade livre. Quem decide é o compare-and-set de
 * `moverUnidade` na unidade nova, que roda antes de qualquer outra escrita.
 */
describe('TrocarUnidade · corrida no Postgres', () => {
	let testBed: TestBed
	let usecase: TrocarUnidade
	let interesses: InteresseRepository
	let negociacoes: NegociacaoRepository
	let unidades: UnidadeRepository
	let unidadeLivre: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				CONDUCAO_REGISTRY,
				SOLICITACAO_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				FOLLOWUP_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = testBed.resolve(TrocarUnidade)
		interesses = testBed.resolve(InteresseRepository)
		negociacoes = testBed.resolve(NegociacaoRepository)
		unidades = testBed.resolve(UnidadeRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		unidadeLivre = await semearUnidade(randomUUID(), { numero: '103' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** Uma negociação ativa, com a unidade dela já presa, como estaria na vida real. */
	const negociacaoAtiva = async (clienteId: string, numero: string) => {
		const unidadeId = await semearUnidade(randomUUID(), { numero })
		await unidades.updateState(unidadeId, EstadoUnidade.DISPONIVEL, EstadoUnidade.EM_NEGOCIACAO, null)

		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)

		const negociacao = Negociacao.criar({
			clienteId,
			unidadeId,
			corretorId: CORRETOR_ID,
			interesseId: interesse.id.value,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		return negociacao.id.value
	}

	it('duas trocas diretas para a mesma unidade livre: uma vence, a outra recebe erro de negócio', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const primeira = await negociacaoAtiva(CLIENTE_ID, '101')
		const segunda = await negociacaoAtiva(outroCliente, '102')

		const trocar = (id: string) =>
			usecase.execute(
				{ id, unidadeNovaId: unidadeLivre, motivo: 'cliente preferiu o andar mais alto' },
				corretor,
			)

		const resultados = await Promise.allSettled([trocar(primeira), trocar(segunda)])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		const perdeu = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
		expect(perdeu).toHaveLength(1)
		expect(['UNIDADE_INDISPONIVEL', 'UNIDADE_JA_EM_NEGOCIACAO']).toContain(
			((perdeu[0] as PromiseRejectedResult).reason as BaseError).code,
		)

		expect((await unidades.findById(unidadeLivre))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		const apontando = [await negociacoes.findById(primeira), await negociacoes.findById(segunda)].filter(
			n => n?.unidadeId?.value === unidadeLivre,
		)
		expect(apontando).toHaveLength(1)
	})
})
