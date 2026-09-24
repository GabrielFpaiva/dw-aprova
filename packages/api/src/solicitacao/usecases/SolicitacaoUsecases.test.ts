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
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { MockConcessoesDeAcesso, MockSolicitacaoRepository } from '@solicitacao/repositories'
import { eventosDe, truncar } from '@test/support'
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
const admin = { usuario: { id: ADMIN, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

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

	const abrir = (ctx = corretor, unidadeNovaId: string | null = unidadeNova) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{
				negociacaoId,
				tipo: unidadeNovaId ? TipoSolicitacao.TROCA_DE_UNIDADE : TipoSolicitacao.CANCELAMENTO,
				motivo: 'cliente preferiu o andar mais alto',
				unidadeNovaId,
			},
			ctx,
		)

	/** Avança a negociação `vezes` etapas, direto na entidade — sem passar por `AvancarEtapa`. */
	const avancarNegociacao = async (vezes: number) => {
		const negociacao = await negociacoes.findById(negociacaoId)
		if (!negociacao) throw new Error('negociação não encontrada no teste')
		for (let i = 0; i < vezes; i++) negociacao.avancar(30)
		await negociacoes.save(negociacao)
	}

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

		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{ id },
			admin,
		)

		expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeNova)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('aprovar o cancelamento encerra a venda e libera a unidade', async () => {
		const { id } = await abrir(corretor, null)

		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{ id },
			admin,
		)

		const negociacao = await negociacoes.findById(negociacaoId)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	/** Critério da spec `2026-09-23-prazo-de-acesso-editavel-design.md`: o prazo é o salvo na G05. */
	it('o cancelamento grava o fim do acesso do corretor com o prazo salvo na G05', async () => {
		await db.insert(regraOperacional).values({ acessoAposFimDias: 15 })
		const { id } = await abrir(corretor, null)

		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{ id },
			admin,
		)

		const negociacao = await negociacoes.findById(negociacaoId)
		const encerrada = negociacao?.encerradaEm as Date
		expect(negociacao?.acessoCorretorAte?.getTime()).toBe(encerrada.getTime() + 15 * 24 * 60 * 60 * 1000)
	})

	it('recusar a troca devolve a unidade nova ao estoque', async () => {
		const { id } = await abrir()

		await new RecusarSolicitacao(solicitacoes, unidades, negociacoes).execute(
			{ id, motivo: 'a unidade nova é de outro empreendimento' },
			admin,
		)

		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeAtual)
	})

	it('abrir, aprovar, recusar e cancelar deixam evento no cliente da negociação', async () => {
		const aprovada = await abrir()
		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{ id: aprovada.id },
			admin,
		)
		const recusada = await abrir(corretor, null)
		await new RecusarSolicitacao(solicitacoes, unidades, negociacoes).execute(
			{ id: recusada.id, motivo: 'fora do prazo' },
			admin,
		)
		const cancelada = await abrir(corretor, null)
		await new CancelarSolicitacao(solicitacoes, unidades, negociacoes).execute({ id: cancelada.id }, corretor)

		expect(await eventosDe('abrir_solicitacao')).toHaveLength(3)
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
		const { id } = await abrir()

		await new CancelarSolicitacao(solicitacoes, unidades, negociacoes).execute({ id }, corretor)

		expect((await solicitacoes.findById(id))?.estado).toBe(EstadoSolicitacao.CANCELADA)
		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('quem não abriu não cancela', async () => {
		const { id } = await abrir()

		const { error } = await tryCatchAsync(() =>
			new CancelarSolicitacao(solicitacoes, unidades, negociacoes).execute({ id }, outroCorretor),
		)

		expect((error as BaseError).code).toBe('SOLICITACAO_NAO_ENCONTRADA')
	})

	it('o corretor não decide, e o administrador não abre', async () => {
		const { id } = await abrir()

		const decidindo = await tryCatchAsync(() =>
			new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
				{ id },
				corretor,
			),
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

	it('a listagem devolve quando a solicitação nasceu', async () => {
		await abrir()

		const { solicitacoes: lista } = await new ListarSolicitacoes(solicitacoes).execute({}, admin)

		expect(lista[0]?.criadaEm).toBeInstanceOf(Date)
		expect(lista[0]?.decididaEm).toBeNull()
	})

	it('não abre troca depois do contrato assinado', async () => {
		await avancarNegociacao(2) // INICIADA -> FINANCIAMENTO_EM_ANDAMENTO -> CONTRATO_ASSINADO

		const { error } = await tryCatchAsync(() => abrir())

		expect((error as BaseError).code).toBe('ETAPA_NAO_ADMITE_TROCA')
		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('aprovar recusa a troca se a etapa avançou depois da abertura', async () => {
		const { id } = await abrir()

		await avancarNegociacao(2) // a negociação foi longe demais enquanto o admin não decidia

		const { error } = await tryCatchAsync(() =>
			new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
				{ id },
				admin,
			),
		)

		expect((error as BaseError).code).toBe('ETAPA_NAO_ADMITE_TROCA')
	})

	it('aprovar sobre negociação já encerrada não quebra em silêncio', async () => {
		const { id } = await abrir(corretor, null)

		await avancarNegociacao(3) // INICIADA -> FINANCIAMENTO -> CONTRATO_ASSINADO -> IMOVEL_ENTREGUE

		const { error } = await tryCatchAsync(() =>
			new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
				{ id },
				admin,
			),
		)

		expect((error as BaseError).code).toBe('NEGOCIACAO_ENCERRADA')
	})

	it('recusar quando a unidade nova já foi devolvida por outra decisão dá erro de negócio, não 500', async () => {
		const { id } = await abrir()

		/**
		 * Simula o perdedor de uma corrida: outra decisão (ex.: o corretor cancelando no
		 * mesmo instante) já devolveu a unidade nova ao estoque antes desta recusa rodar.
		 * Contra o mock, a unidade já não está mais em `EM_NEGOCIACAO`/`RESERVADA`, e
		 * `cancelarNegociacao()` recusa a transição — o mesmo `TRANSICAO_DE_UNIDADE_INVALIDA`
		 * que o compare-and-set do Postgres devolveria como `UNIDADE_INDISPONIVEL` se a
		 * corrida acontecesse no meio da chamada em vez de antes dela. As duas rotas mapeiam
		 * os dois códigos, então o que importa aqui é que não vira 500.
		 */
		const nova = await unidades.findById(unidadeNova)
		nova?.cancelarNegociacao()
		if (nova) await unidades.save(nova)

		const { error } = await tryCatchAsync(() =>
			new RecusarSolicitacao(solicitacoes, unidades, negociacoes).execute(
				{ id, motivo: 'a unidade nova é de outro empreendimento' },
				admin,
			),
		)

		expect(['UNIDADE_INDISPONIVEL', 'TRANSICAO_DE_UNIDADE_INVALIDA']).toContain((error as BaseError).code)
	})

	it('recusar um cancelamento não mexe no estoque', async () => {
		const { id } = await abrir(corretor, null)

		const resultado = await new RecusarSolicitacao(solicitacoes, unidades, negociacoes).execute(
			{ id, motivo: 'cliente convenceu o corretor a manter a venda' },
			admin,
		)

		expect(resultado.estado).toBe(EstadoSolicitacao.RECUSADA)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('cancelar um cancelamento não mexe no estoque', async () => {
		const { id } = await abrir(corretor, null)

		const resultado = await new CancelarSolicitacao(solicitacoes, unidades, negociacoes).execute(
			{ id },
			corretor,
		)

		expect(resultado.estado).toBe(EstadoSolicitacao.CANCELADA)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('cancelamento com unidadeNovaId preenchido é rejeitado na entrada', async () => {
		const { error } = await tryCatchAsync(() =>
			new AbrirSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
				{
					negociacaoId,
					tipo: TipoSolicitacao.CANCELAMENTO,
					motivo: 'cliente desistiu',
					unidadeNovaId: unidadeNova,
				},
				corretor,
			),
		)

		expect(error).toBeInstanceOf(ZodError)
	})

	it('troca sem unidadeNovaId é rejeitada na entrada, não como erro de estoque', async () => {
		const { error } = await tryCatchAsync(() =>
			new AbrirSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
				{
					negociacaoId,
					tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
					motivo: 'cliente preferiu o andar mais alto',
					unidadeNovaId: null,
				},
				corretor,
			),
		)

		expect(error).toBeInstanceOf(ZodError)
	})
	/**
	 * Trocar de apartamento com processo da Caixa vivo deixaria protocolo, simulação e
	 * contrato emitido apontando para o imóvel antigo — e o índice único do processo vivo
	 * ainda impediria abrir um limpo para o novo. Enquanto o financiamento estiver de pé, a
	 * troca não passa: a saída é a recusa da Caixa ou o cancelamento da negociação.
	 */
	const abrirProcesso = async () => {
		await avancarNegociacao(1)
		await processos.salvar(ProcessoCaixa.criar({ negociacaoId, abertoPor: CORRETOR }))
	}

	it('não abre troca com processo da Caixa vivo', async () => {
		await abrirProcesso()

		const { error } = await tryCatchAsync(() => abrir())

		expect((error as BaseError).code).toBe('TROCA_COM_FINANCIAMENTO_VIVO')
		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('o cancelamento continua passando com processo vivo', async () => {
		await abrirProcesso()

		const { id } = await abrir(corretor, null)
		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{ id },
			admin,
		)

		expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.CANCELADA)
	})

	it('processo aberto depois do pedido barra a troca na aprovação', async () => {
		const { id } = await abrir()
		await abrirProcesso()

		const { error } = await tryCatchAsync(() =>
			new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
				{ id },
				admin,
			),
		)

		expect((error as BaseError).code).toBe('TROCA_COM_FINANCIAMENTO_VIVO')
		expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeAtual)
	})

	it('processo recusado libera a troca de novo', async () => {
		await avancarNegociacao(1)
		const processo = ProcessoCaixa.criar({ negociacaoId, abertoPor: CORRETOR })
		for (const etapa of ['SIMULACAO', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'RECUSADO'] as const)
			processo.avancar(EtapaProcesso[etapa])
		await processos.salvar(processo)

		const { id } = await abrir()
		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{ id },
			admin,
		)

		expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeNova)
	})
})
