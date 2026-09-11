import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { INSTANCE_REGISTRY } from '@solicitacao/registry'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { SolicitacaoRepository } from './SolicitacaoRepository'

const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'

describe('SolicitacaoRepository', () => {
	let testBed: TestBed
	let repository: SolicitacaoRepository
	let interesses: InteresseRepository
	let negociacoes: NegociacaoRepository
	let negociacaoId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, NEGOCIACAO_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(SolicitacaoRepository)
		interesses = testBed.resolve(InteresseRepository)
		negociacoes = testBed.resolve(NegociacaoRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE_A, { numero: '101' })
		await semearUnidade(UNIDADE_B, { numero: '102' })

		const interesse = Interesse.criar({
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
		})
		await interesses.save(interesse)

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId: interesse.id.value,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const troca = (solicitanteId = CORRETOR_ID) =>
		Solicitacao.criar({
			negociacaoId,
			tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
			solicitanteId,
			motivo: 'cliente preferiu o andar mais alto',
			unidadeNovaId: UNIDADE_B,
		})

	/**
	 * `solicitacao_negociacao_pendente_unica` não deixa duas solicitações pendentes na
	 * mesma negociação, então uma segunda pendente exige uma segunda negociação de verdade —
	 * a FK também exige isso. Cancelamento, e não troca, porque `unidadeNovaId` nulo não
	 * esbarra em `solicitacao_unidade_nova_pendente_unica` (a `troca()` acima já ocupa
	 * `UNIDADE_B` como destino).
	 */
	const abrirOutraNegociacaoComCancelamento = async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const outroInteresse = Interesse.criar({
			clienteId: outroCliente,
			unidadeId: UNIDADE_B,
			corretorId: CORRETOR_ID,
		})
		await interesses.save(outroInteresse)

		const outraNegociacao = Negociacao.criar({
			clienteId: outroCliente,
			unidadeId: UNIDADE_B,
			corretorId: CORRETOR_ID,
			interesseId: outroInteresse.id.value,
			correspondenteId: null,
		})
		await negociacoes.save(outraNegociacao)

		return Solicitacao.criar({
			negociacaoId: outraNegociacao.id.value,
			tipo: TipoSolicitacao.CANCELAMENTO,
			solicitanteId: CORRETOR_ID,
			motivo: 'cliente desistiu',
			unidadeNovaId: null,
		})
	}

	it('grava e lê pelo id', async () => {
		const solicitacao = troca()
		await repository.save(solicitacao)

		expect((await repository.findById(solicitacao.id.value))?.unidadeNovaId?.value).toBe(UNIDADE_B)
	})

	it('acha a pendente da negociação, e some quando decidida', async () => {
		const solicitacao = troca()
		await repository.save(solicitacao)

		expect((await repository.findPendenteDaNegociacao(negociacaoId))?.id.value).toBe(solicitacao.id.value)

		solicitacao.aprovar(CORRETOR_ID)
		await repository.save(solicitacao)

		expect(await repository.findPendenteDaNegociacao(negociacaoId)).toBeNull()
	})

	it('a decisão sobrevive à regravação', async () => {
		const solicitacao = troca()
		await repository.save(solicitacao)
		solicitacao.recusar(CORRETOR_ID, 'a unidade nova é de outro empreendimento')
		await repository.save(solicitacao)

		const lida = await repository.findById(solicitacao.id.value)
		expect(lida?.estado).toBe(EstadoSolicitacao.RECUSADA)
		expect(lida?.motivoDecisao).toBe('a unidade nova é de outro empreendimento')
	})

	it('filtra por solicitante e por estado', async () => {
		const minha = troca()
		await repository.save(minha)

		expect(await repository.findMany({ solicitanteId: CORRETOR_ID }, PAGINA_INTEIRA)).toHaveLength(1)
		expect(await repository.findMany({ solicitanteId: OUTRO_CORRETOR }, PAGINA_INTEIRA)).toHaveLength(0)
		expect(await repository.findMany({ estado: EstadoSolicitacao.PENDENTE }, PAGINA_INTEIRA)).toHaveLength(1)
		expect(await repository.findMany({ estado: EstadoSolicitacao.APROVADA }, PAGINA_INTEIRA)).toHaveLength(0)
	})

	/**
	 * Um por vez, e não em lote: `created_at` é `now()`, que numa transação só devolve o
	 * mesmo instante para todas as linhas — e aí o teste mediria o desempate por `id`, não a
	 * data. Ver o mesmo teste em `NegociacaoRepository.test.ts` e `InteresseRepository.test.ts`.
	 */
	it('devolve a mais nova primeiro', async () => {
		const a = troca()
		await repository.save(a)

		const b = await abrirOutraNegociacaoComCancelamento()
		await repository.save(b)

		const pagina = await repository.findMany({}, PAGINA_INTEIRA)

		expect(pagina.map(solicitacao => solicitacao.id.value)).toEqual([b.id.value, a.id.value])
	})
})
