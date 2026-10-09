import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockUnidadeRepository } from '@estoque/repositories'
import { ProcessoCaixa } from '@financiamento/entities'
import { EtapaProcesso } from '@financiamento/enums'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { MockConcessoesDeAcesso, MockSolicitacaoRepository } from '@solicitacao/repositories'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { aprovarCredito } from '@test/support/financiamento'
import { ZodError } from 'zod'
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
const admin = { usuario: { id: ADMIN, email: 'admin@dw.com', papel: Papel.GERENTE } }

/**
 * Desde a fase 1A da spec `2026-09-23-hub-sem-admin-design.md`, troca e cancelamento são ação
 * direta do corretor (`@conducao/usecases`) e `AbrirSolicitacao` só abre liberação de acesso. O
 * que sobra da fila antiga é o administrador decidir os pedidos que ficaram pendentes de antes —
 * ele a zera durante a fase 1, e a migração da fase 2 exige a fila vazia. Os pedidos entram
 * direto no repositório, do jeito que `AbrirSolicitacao` os deixava (a troca pré-bloqueava a
 * unidade nova).
 */
describe('solicitacao · usecases', () => {
	let solicitacoes: MockSolicitacaoRepository
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let concessoes: MockConcessoesDeAcesso
	let processos: MockProcessoCaixaRepository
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
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do `Handler`.
		await truncar(['evento_auditoria', 'regra_operacional'])
		solicitacoes = new MockSolicitacaoRepository()
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()
		concessoes = new MockConcessoesDeAcesso()
		processos = new MockProcessoCaixaRepository(negociacoes)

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

	/** O pedido pendente que `AbrirSolicitacao` deixava antes da fase 1A. */
	const pedidoAntigo = async (tipo: TipoSolicitacao.TROCA_DE_UNIDADE | TipoSolicitacao.CANCELAMENTO) => {
		const ehTroca = tipo === TipoSolicitacao.TROCA_DE_UNIDADE
		if (ehTroca) {
			const nova = await unidades.findById(unidadeNova)
			if (!nova) throw new Error('unidade nova não encontrada no teste')
			nova.entrarEmNegociacao()
			await unidades.save(nova)
		}
		const solicitacao = Solicitacao.criar({
			negociacaoId,
			tipo,
			solicitanteId: CORRETOR,
			motivo: 'cliente preferiu o andar mais alto',
			unidadeNovaId: ehTroca ? unidadeNova : null,
		})
		await solicitacoes.save(solicitacao)
		return { id: solicitacao.id.value }
	}
	const troca = () => pedidoAntigo(TipoSolicitacao.TROCA_DE_UNIDADE)
	const cancelamento = () => pedidoAntigo(TipoSolicitacao.CANCELAMENTO)

	const abrir = (ctx: ExecutionContext, tipo: TipoSolicitacao = TipoSolicitacao.LIBERACAO_DE_ACESSO) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, concessoes).execute(
			{ negociacaoId, tipo, motivo: 'preciso conferir um dado' },
			ctx,
		)
	const aprovar = (id: string, ctx: ExecutionContext = admin) =>
		new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute({ id }, ctx)
	const recusar = (id: string, motivo: string) =>
		new RecusarSolicitacao(solicitacoes, unidades, negociacoes).execute({ id, motivo }, admin)
	const cancelar = (id: string, ctx: ExecutionContext = corretor) =>
		new CancelarSolicitacao(solicitacoes, unidades, negociacoes).execute({ id }, ctx)

	/** Avança a negociação `vezes` etapas, direto na entidade — sem passar por `AvancarEtapa`. */
	const avancarNegociacao = async (vezes: number) => {
		const negociacao = await negociacoes.findById(negociacaoId)
		if (!negociacao) throw new Error('negociação não encontrada no teste')
		for (let i = 0; i < vezes; i++) {
			// o contrato sai da assinatura, com o VGV (task 70)
			if (negociacao.etapa === EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
				negociacao.assinarContrato({ vgv: '180000.00', comissaoPercentual: null, em: new Date() })
			else negociacao.avancar(30)
		}
		await negociacoes.save(negociacao)
	}

	const abrirProcesso = async () => {
		await avancarNegociacao(1)
		await processos.salvar(ProcessoCaixa.criar({ negociacaoId, abertoPor: CORRETOR }))
	}

	describe('AbrirSolicitacao só abre liberação de acesso', () => {
		for (const tipo of [TipoSolicitacao.TROCA_DE_UNIDADE, TipoSolicitacao.CANCELAMENTO])
			it(`${tipo} é recusado na entrada e não deixa pedido`, async () => {
				expect(await erroDe(abrir(corretor, tipo))).toBeInstanceOf(ZodError)
				expect(await solicitacoes.findPendenteDaNegociacao(negociacaoId)).toBeNull()
				expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
			})

		it('o administrador não abre', async () => {
			expect((await erroDe(abrir(admin))).code).toBe('NAO_AUTORIZADO')
		})

		it('o corretor de outra carteira não alcança a negociação', async () => {
			expect((await erroDe(abrir(outroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		})
	})

	describe('o administrador ainda decide os pedidos antigos', () => {
		it('aprovar a troca reaponta a negociação e devolve a antiga ao estoque', async () => {
			const { id } = await troca()

			await aprovar(id)

			expect((await negociacoes.findById(negociacaoId))?.unidadeId?.value).toBe(unidadeNova)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
			expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('aprovar o cancelamento encerra a venda e libera a unidade', async () => {
			const { id } = await cancelamento()

			await aprovar(id)

			expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.CANCELADA)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('recusar a troca devolve a unidade nova ao estoque', async () => {
			const { id } = await troca()

			await recusar(id, 'a unidade nova é de outro empreendimento')

			expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
			expect((await negociacoes.findById(negociacaoId))?.unidadeId?.value).toBe(unidadeAtual)
		})

		it('aprovar, recusar e cancelar deixam evento no cliente da negociação', async () => {
			const aprovada = await troca()
			await aprovar(aprovada.id)
			const recusada = await cancelamento()
			await recusar(recusada.id, 'fora do prazo')
			const cancelada = await cancelamento()
			await cancelar(cancelada.id)

			expect((await eventosDe('aprovar_solicitacao'))[0]).toMatchObject({
				entidadeId: aprovada.id,
				clienteId: CLIENTE,
				dados: { tipo: TipoSolicitacao.TROCA_DE_UNIDADE, estado: EstadoSolicitacao.APROVADA },
			})
			expect((await eventosDe('recusar_solicitacao'))[0]).toMatchObject({
				clienteId: CLIENTE,
				dados: { motivo: 'fora do prazo' },
			})
			expect((await eventosDe('cancelar_solicitacao'))[0]).toMatchObject({
				entidadeId: cancelada.id,
				clienteId: CLIENTE,
			})
		})

		it('o solicitante cancela a própria, e a unidade nova volta', async () => {
			const { id } = await troca()

			await cancelar(id)

			expect((await solicitacoes.findById(id))?.estado).toBe(EstadoSolicitacao.CANCELADA)
			expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('quem não abriu não cancela', async () => {
			const { id } = await troca()

			expect((await erroDe(cancelar(id, outroCorretor))).code).toBe('SOLICITACAO_NAO_ENCONTRADA')
		})

		it('o corretor não decide', async () => {
			const { id } = await troca()

			expect((await erroDe(aprovar(id, corretor))).code).toBe('NAO_AUTORIZADO')
		})

		it('a fila do administrador traz as pendentes; a do corretor, as dele', async () => {
			await troca()

			const doAdmin = await new ListarSolicitacoes(solicitacoes).execute(
				{ estado: EstadoSolicitacao.PENDENTE },
				admin,
			)
			expect(doAdmin.solicitacoes).toHaveLength(1)

			const doOutro = await new ListarSolicitacoes(solicitacoes).execute({}, outroCorretor)
			expect(doOutro.solicitacoes).toHaveLength(0)
		})

		it('a listagem devolve quando a solicitação nasceu', async () => {
			await troca()

			const { solicitacoes: lista } = await new ListarSolicitacoes(solicitacoes).execute({}, admin)

			expect(lista[0]?.criadaEm).toBeInstanceOf(Date)
			expect(lista[0]?.decididaEm).toBeNull()
		})

		it('aprovar recusa a troca se a etapa avançou depois do pedido', async () => {
			const { id } = await troca()
			await avancarNegociacao(2) // INICIADA -> FINANCIAMENTO_EM_ANDAMENTO -> CONTRATO_ASSINADO

			expect((await erroDe(aprovar(id))).code).toBe('ETAPA_NAO_ADMITE_TROCA')
		})

		it('aprovar sobre negociação já encerrada não quebra em silêncio', async () => {
			const { id } = await cancelamento()
			await avancarNegociacao(3) // ... -> IMOVEL_ENTREGUE

			expect((await erroDe(aprovar(id))).code).toBe('NEGOCIACAO_ENCERRADA')
		})

		it('recusar quando a unidade nova já foi devolvida dá erro de negócio, não 500', async () => {
			const { id } = await troca()
			const nova = await unidades.findById(unidadeNova)
			nova?.cancelarNegociacao()
			if (nova) await unidades.save(nova)

			const erro = await erroDe(recusar(id, 'a unidade nova é de outro empreendimento'))

			expect(['UNIDADE_INDISPONIVEL', 'TRANSICAO_DE_UNIDADE_INVALIDA']).toContain(erro.code ?? '')
		})

		it('recusar um cancelamento não mexe no estoque', async () => {
			const { id } = await cancelamento()

			const resultado = await recusar(id, 'cliente convenceu o corretor a manter a venda')

			expect(resultado.estado).toBe(EstadoSolicitacao.RECUSADA)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('cancelar um cancelamento não mexe no estoque', async () => {
			const { id } = await cancelamento()

			const resultado = await cancelar(id)

			expect(resultado.estado).toBe(EstadoSolicitacao.CANCELADA)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('o cancelamento antigo com processo vivo é recusado e nada se move', async () => {
			await abrirProcesso()
			const { id } = await cancelamento()

			expect((await erroDe(aprovar(id))).code).toBe('CANCELAMENTO_COM_PROCESSO_VIVO')
			expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(
				EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
			)
			expect((await solicitacoes.findById(id))?.estado).toBe(EstadoSolicitacao.PENDENTE)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('o cancelamento antigo sem processo vivo aprova como sempre', async () => {
			await avancarNegociacao(1)
			const { id } = await cancelamento()

			const resultado = await aprovar(id)

			expect(resultado).toEqual({
				estado: EstadoSolicitacao.APROVADA,
				etapa: EtapaNegociacao.CANCELADA,
			})
			expect((await solicitacoes.findById(id))?.estado).toBe(EstadoSolicitacao.APROVADA)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('processo aberto depois do pedido barra a troca na aprovação', async () => {
			const { id } = await troca()
			await abrirProcesso()

			expect((await erroDe(aprovar(id))).code).toBe('TROCA_COM_FINANCIAMENTO_VIVO')
			expect((await negociacoes.findById(negociacaoId))?.unidadeId?.value).toBe(unidadeAtual)
		})

		it('processo cancelado libera a troca de novo', async () => {
			await avancarNegociacao(1)
			const processo = ProcessoCaixa.criar({ negociacaoId, abertoPor: CORRETOR })
			aprovarCredito(processo, CORRETOR)
			for (const etapa of [
				'SIMULACAO',
				'AGUARDANDO_ASSINATURA',
				'DOCUMENTACAO_ENVIADA',
				'EM_ANALISE',
			] as const)
				processo.avancar(EtapaProcesso[etapa])
			processo.cancelar()
			await processos.salvar(processo)

			const { id } = await troca()
			await aprovar(id)

			expect((await negociacoes.findById(negociacaoId))?.unidadeId?.value).toBe(unidadeNova)
		})
	})
})
