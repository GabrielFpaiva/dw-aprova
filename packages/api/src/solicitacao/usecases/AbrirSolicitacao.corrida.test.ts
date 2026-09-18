import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { EstadoUnidade } from '@estoque/enums'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import type { InstanceRegistry } from '@shared/types/Registry'
import { TipoSolicitacao } from '@solicitacao/enums'
import { INSTANCE_REGISTRY } from '@solicitacao/registry'
import { ConcessoesDeAcesso, MockConcessoesDeAcesso } from '@solicitacao/repositories'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { AbrirSolicitacao } from './AbrirSolicitacao'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

/**
 * `AbrirSolicitacao` depende de `ConcessoesDeAcesso`, o port que este módulo declara e
 * `documento` implementa (`ConcessoesDeAcessoAoDocumento`). Este teste não exercita
 * `LIBERACAO_DE_ACESSO` — só a corrida de troca —, então o fake deste módulo resolve o
 * token sem puxar `documento` para dentro de um teste de `solicitacao`.
 */
const CONCESSOES_DE_ACESSO_REGISTRY: InstanceRegistry = {
	mock: [{ token: ConcessoesDeAcesso, instance: MockConcessoesDeAcesso }],
	integration: [{ token: ConcessoesDeAcesso, instance: MockConcessoesDeAcesso }],
	real: [{ token: ConcessoesDeAcesso, instance: MockConcessoesDeAcesso }],
}

describe('AbrirSolicitacao · corrida', () => {
	let testBed: TestBed
	let usecase: AbrirSolicitacao
	let interesses: InteresseRepository
	let negociacoes: NegociacaoRepository
	let unidades: UnidadeRepository
	let unidadeLivre: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				CONCESSOES_DE_ACESSO_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = testBed.resolve(AbrirSolicitacao)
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

	/** Uma negociação ativa, com a unidade dela já bloqueada, como estaria na vida real. */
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

	it('duas trocas simultâneas para a mesma unidade nova: uma abre, a outra recebe erro de negócio', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const primeira = await negociacaoAtiva(CLIENTE_ID, '101')
		const segunda = await negociacaoAtiva(outroCliente, '102')

		const pedido = (negociacaoId: string) =>
			usecase.execute(
				{
					negociacaoId,
					tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
					motivo: 'cliente preferiu o andar mais alto',
					unidadeNovaId: unidadeLivre,
				},
				corretor,
			)

		const resultados = await Promise.allSettled([pedido(primeira), pedido(segunda)])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)

		const perdeu = resultados.filter(r => r.status === 'rejected')
		expect(perdeu).toHaveLength(1)

		const codigo = ((perdeu[0] as PromiseRejectedResult).reason as BaseError).code
		expect(['UNIDADE_JA_EM_NEGOCIACAO', 'UNIDADE_INDISPONIVEL']).toContain(codigo)
	})
})
