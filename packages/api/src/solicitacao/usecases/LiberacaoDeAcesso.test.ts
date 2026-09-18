import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { AcessoDocumentoRepository, MockAcessoDocumentoRepository } from '@documento/repositories'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TipoSolicitacao } from '@solicitacao/enums'
import { MockSolicitacaoRepository } from '@solicitacao/repositories'
import { AbrirSolicitacao, AprovarSolicitacao, RecusarSolicitacao } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const ADMIN = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const admin = { usuario: { id: ADMIN, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

const DIA = 24 * 60 * 60 * 1000

/**
 * `AbrirSolicitacao`/`AprovarSolicitacao`/`RecusarSolicitacao` para `LIBERACAO_DE_ACESSO` —
 * o "Pedir ao admin" da B09. Não abre uma fila nova: é a mesma `Solicitacao` das telas 32/33,
 * com um tipo a mais.
 */
describe('LIBERACAO_DE_ACESSO — o "Pedir ao admin"', () => {
	let solicitacoes: MockSolicitacaoRepository
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let acessos: AcessoDocumentoRepository
	let negociacaoId: string

	beforeEach(() => {
		solicitacoes = new MockSolicitacaoRepository()
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()
		acessos = new MockAcessoDocumentoRepository()
		negociacaoId = ''
	})

	/** Negociação ainda em curso — `alcanca` responde `NEGOCIACAO_ABERTA`. */
	const negociacaoAberta = async () => {
		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	}

	/** Negociação encerrada há `dias` dias — o mesmo relógio que `AcessoAoDocumento` lê. */
	const negociacaoEncerradaHa = async (dias: number) => {
		const negociacao = Negociacao.restore({
			id: crypto.randomUUID(),
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
			etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
			encerradaEm: new Date(Date.now() - dias * DIA),
			motivoEncerramento: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	}

	const pedir = (ctx = corretor) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, unidades).execute(
			{
				negociacaoId,
				tipo: TipoSolicitacao.LIBERACAO_DE_ACESSO,
				motivo: 'preciso conferir um dado com a Caixa',
				unidadeNovaId: null,
			},
			ctx,
		)

	const abrirTroca = (unidadeNovaId: string) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, unidades).execute(
			{
				negociacaoId,
				tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
				motivo: 'cliente preferiu outra unidade',
				unidadeNovaId,
			},
			corretor,
		)

	const aprovar = (id: string) =>
		new AprovarSolicitacao(solicitacoes, negociacoes, unidades, acessos).execute({ id }, admin)

	const recusar = (id: string, motivo: string) =>
		new RecusarSolicitacao(solicitacoes, unidades).execute({ id, motivo }, admin)

	it('pedir liberação de negociação ainda aberta é recusado', async () => {
		await negociacaoAberta()

		const erro = await tryCatchAsync(() => pedir()).then(r => r.error as BaseError)

		expect(erro.code).toBe('NEGOCIACAO_NAO_ENCERRADA')
	})

	it('pedir liberação com o prazo ainda correndo é recusado — o acesso não expirou', async () => {
		await negociacaoEncerradaHa(10)

		const erro = await tryCatchAsync(() => pedir()).then(r => r.error as BaseError)

		expect(erro.code).toBe('NEGOCIACAO_NAO_ENCERRADA')
	})

	it('aprovar grava a concessão, e o corretor volta a alcançar', async () => {
		await negociacaoEncerradaHa(90)

		const { id: solicitacaoId } = await pedir()
		await aprovar(solicitacaoId)

		expect(await acessos.temConcessaoViva(negociacaoId, CORRETOR, new Date())).toBe(true)
	})

	it('recusar não concede nada', async () => {
		await negociacaoEncerradaHa(90)

		const { id: solicitacaoId } = await pedir()
		await recusar(solicitacaoId, 'processo já encerrado, não há o que conferir')

		expect(await acessos.temConcessaoViva(negociacaoId, CORRETOR, new Date())).toBe(false)
	})

	/**
	 * O único parcial de `negociacao_id` onde `PENDENTE` impede duas solicitações abertas na
	 * mesma negociação. Troca e cancelamento só existem em negociação aberta; liberação só
	 * em encerrada. Os domínios não se cruzam, então a restrição nunca recusa pedido
	 * legítimo — quem recusa a troca aqui é a etapa, não o índice.
	 */
	it('troca e liberação nunca competem pelo índice: a troca é recusada pela etapa', async () => {
		await negociacaoEncerradaHa(90)
		await pedir()

		const erro = await tryCatchAsync(() => abrirTroca(crypto.randomUUID())).then(r => r.error as BaseError)

		expect(erro.code).not.toBe('SOLICITACAO_PENDENTE_EXISTE')
	})

	it('a concessão não pode ser revogada pela porta', () => {
		const metodos = Object.getOwnPropertyNames(AcessoDocumentoRepository.prototype)

		expect(metodos).not.toContain('revogar')
	})
})
