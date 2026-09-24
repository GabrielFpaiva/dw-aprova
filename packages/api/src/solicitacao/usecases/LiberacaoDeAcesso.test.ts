import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockUnidadeRepository } from '@estoque/repositories'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TipoSolicitacao } from '@solicitacao/enums'
import {
	ConcessoesDeAcesso,
	MockConcessoesDeAcesso,
	MockSolicitacaoRepository,
} from '@solicitacao/repositories'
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
 *
 * Usa `MockConcessoesDeAcesso`, o fake deste módulo para o port de `documento` — não a conta
 * real dos 30 dias, que mora do outro lado da porta (`ConcessoesDeAcessoAoDocumento`, com
 * contrato próprio em `documento/usecases/PedirLiberacaoDeAcesso.test.ts`, incluindo o
 * round-trip completo até um usecase de leitura de documento). Este arquivo prova a regra de
 * `solicitacao`: quando o pedido é aceito e quando não é, e o que aprovar/recusar fazem com a
 * concessão — sem depender de `documento` para isso.
 */
describe('LIBERACAO_DE_ACESSO — o "Pedir ao admin"', () => {
	let solicitacoes: MockSolicitacaoRepository
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let concessoes: MockConcessoesDeAcesso
	let processos: MockProcessoCaixaRepository
	let negociacaoId: string

	beforeEach(() => {
		solicitacoes = new MockSolicitacaoRepository()
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()
		concessoes = new MockConcessoesDeAcesso()
		processos = new MockProcessoCaixaRepository(negociacoes)
		negociacaoId = ''
	})

	/** Negociação ainda em curso — o prazo comum nunca expira enquanto ela está aberta. */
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

	/**
	 * Negociação encerrada, com o prazo marcado como expirado ou não no fake — quem decide
	 * *se* o prazo expirou é `documento`, do outro lado do port; aqui só se simula a resposta.
	 */
	const negociacaoEncerrada = async ({ prazoExpirado }: { prazoExpirado: boolean }) => {
		const negociacao = Negociacao.restore({
			id: crypto.randomUUID(),
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
			etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
			encerradaEm: new Date(Date.now() - 40 * DIA),
			// o que a negociação teria gravado ao encerrar: o prazo padrão, 30 dias
			acessoCorretorAte: new Date(new Date(Date.now() - 40 * DIA).getTime() + 30 * 24 * 60 * 60 * 1000),
			motivoEncerramento: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
		if (prazoExpirado) concessoes.marcarExpirado(negociacaoId, CORRETOR)
	}

	const pedir = (ctx = corretor) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{
				negociacaoId,
				tipo: TipoSolicitacao.LIBERACAO_DE_ACESSO,
				motivo: 'preciso conferir um dado com a Caixa',
				unidadeNovaId: null,
			},
			ctx,
		)

	const abrirTroca = (unidadeNovaId: string) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{
				negociacaoId,
				tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
				motivo: 'cliente preferiu outra unidade',
				unidadeNovaId,
			},
			corretor,
		)

	const aprovar = (id: string) =>
		new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute({ id }, admin)

	const recusar = (id: string, motivo: string) =>
		new RecusarSolicitacao(solicitacoes, unidades, negociacoes).execute({ id, motivo }, admin)

	it('pedir liberação de negociação ainda aberta é recusado', async () => {
		await negociacaoAberta()

		const erro = await tryCatchAsync(() => pedir()).then(r => r.error as BaseError)

		expect(erro.code).toBe('NEGOCIACAO_NAO_ENCERRADA')
	})

	it('pedir liberação com o prazo ainda correndo é recusado — o acesso não expirou', async () => {
		await negociacaoEncerrada({ prazoExpirado: false })

		const erro = await tryCatchAsync(() => pedir()).then(r => r.error as BaseError)

		expect(erro.code).toBe('NEGOCIACAO_NAO_ENCERRADA')
	})

	it('aprovar grava a concessão através do port de documento', async () => {
		await negociacaoEncerrada({ prazoExpirado: true })

		const { id: solicitacaoId } = await pedir()
		await aprovar(solicitacaoId)

		expect(concessoes.concedidas).toEqual([
			{
				negociacaoId,
				concedidoA: CORRETOR,
				concedidoPor: ADMIN,
				motivo: 'preciso conferir um dado com a Caixa',
			},
		])
	})

	it('recusar não concede nada', async () => {
		await negociacaoEncerrada({ prazoExpirado: true })

		const { id: solicitacaoId } = await pedir()
		await recusar(solicitacaoId, 'processo já encerrado, não há o que conferir')

		expect(concessoes.concedidas).toEqual([])
	})

	/**
	 * O único parcial de `negociacao_id` onde `PENDENTE` impede duas solicitações abertas na
	 * mesma negociação. Troca e cancelamento só existem em negociação aberta; liberação só
	 * em encerrada. Os domínios não se cruzam, então a restrição nunca recusa pedido
	 * legítimo — quem recusa a troca aqui é a etapa, não o índice.
	 */
	it('troca e liberação nunca competem pelo índice: a troca é recusada pela etapa', async () => {
		await negociacaoEncerrada({ prazoExpirado: true })
		await pedir()

		const erro = await tryCatchAsync(() => abrirTroca(crypto.randomUUID())).then(r => r.error as BaseError)

		expect(erro.code).not.toBe('SOLICITACAO_PENDENTE_EXISTE')
	})

	it('o port de concessões não oferece jeito de revogar', () => {
		const metodos = Object.getOwnPropertyNames(ConcessoesDeAcesso.prototype)

		expect(metodos).not.toContain('revogar')
	})
})
