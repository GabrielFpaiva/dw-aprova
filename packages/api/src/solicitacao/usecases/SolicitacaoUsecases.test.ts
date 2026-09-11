import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { MockSolicitacaoRepository } from '@solicitacao/repositories'
import {
	AbrirSolicitacao,
	AprovarSolicitacao,
	CancelarSolicitacao,
	ListarSolicitacoes,
	RecusarSolicitacao,
} from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const ADMIN = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const admin = { usuario: { id: ADMIN, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

describe('solicitacao · usecases', () => {
	let solicitacoes: MockSolicitacaoRepository
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let negociacaoId: string
	let unidadeAtual: string
	let unidadeNova: string

	const criarUnidade = async (numero: string) => {
		const unidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero,
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(unidade)
		return unidade
	}

	beforeEach(async () => {
		solicitacoes = new MockSolicitacaoRepository()
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()

		const atual = await criarUnidade('101')
		atual.entrarEmNegociacao()
		await unidades.save(atual)
		unidadeAtual = atual.id.value

		unidadeNova = (await criarUnidade('102')).id.value

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: unidadeAtual,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	const abrir = (ctx = corretor, unidadeNovaId: string | null = unidadeNova) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, unidades).execute(
			{
				negociacaoId,
				tipo: unidadeNovaId ? TipoSolicitacao.TROCA_DE_UNIDADE : TipoSolicitacao.CANCELAMENTO,
				motivo: 'cliente preferiu o andar mais alto',
				unidadeNovaId,
			},
			ctx,
		)

	it('a troca pré-bloqueia a unidade nova', async () => {
		await abrir()

		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('o cancelamento não mexe no estoque', async () => {
		await abrir(corretor, null)

		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('não abre duas pendentes na mesma negociação', async () => {
		await abrir()

		const { error } = await tryCatchAsync(() => abrir(corretor, null))

		expect((error as BaseError).code).toBe('SOLICITACAO_PENDENTE_EXISTE')
	})

	it('não troca pela unidade que já é da negociação', async () => {
		const { error } = await tryCatchAsync(() => abrir(corretor, unidadeAtual))

		expect((error as BaseError).code).toBe('TROCA_PELA_MESMA_UNIDADE')
	})

	it('o corretor de outra carteira não abre solicitação alheia', async () => {
		const { error } = await tryCatchAsync(() => abrir(outroCorretor))

		expect((error as BaseError).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	it('aprovar a troca reaponta a negociação e devolve a antiga ao estoque', async () => {
		const { id } = await abrir()

		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades).execute({ id }, admin)

		expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeNova)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('aprovar o cancelamento encerra a venda e libera a unidade', async () => {
		const { id } = await abrir(corretor, null)

		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades).execute({ id }, admin)

		const negociacao = await negociacoes.findById(negociacaoId)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('recusar a troca devolve a unidade nova ao estoque', async () => {
		const { id } = await abrir()

		await new RecusarSolicitacao(solicitacoes, unidades).execute(
			{ id, motivo: 'a unidade nova é de outro empreendimento' },
			admin,
		)

		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeAtual)
	})

	it('o solicitante cancela a própria, e a unidade nova volta', async () => {
		const { id } = await abrir()

		await new CancelarSolicitacao(solicitacoes, unidades).execute({ id }, corretor)

		expect((await solicitacoes.findById(id))?.estado).toBe(EstadoSolicitacao.CANCELADA)
		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('quem não abriu não cancela', async () => {
		const { id } = await abrir()

		const { error } = await tryCatchAsync(() =>
			new CancelarSolicitacao(solicitacoes, unidades).execute({ id }, outroCorretor),
		)

		expect((error as BaseError).code).toBe('SOLICITACAO_NAO_ENCONTRADA')
	})

	it('o corretor não decide, e o administrador não abre', async () => {
		const { id } = await abrir()

		const decidindo = await tryCatchAsync(() =>
			new AprovarSolicitacao(solicitacoes, negociacoes, unidades).execute({ id }, corretor),
		)
		expect((decidindo.error as BaseError).code).toBe('NAO_AUTORIZADO')

		const abrindo = await tryCatchAsync(() => abrir(admin, null))
		expect((abrindo.error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('a fila do administrador traz as pendentes; a do corretor, as dele', async () => {
		await abrir()

		const doAdmin = await new ListarSolicitacoes(solicitacoes).execute(
			{ estado: EstadoSolicitacao.PENDENTE },
			admin,
		)
		expect(doAdmin.solicitacoes).toHaveLength(1)

		const doOutro = await new ListarSolicitacoes(solicitacoes).execute({}, outroCorretor)
		expect(doOutro.solicitacoes).toHaveLength(0)
	})
})
