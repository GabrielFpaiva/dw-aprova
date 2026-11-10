import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { gravarEventos } from '@shared/auditoria/gravar'
import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	documento,
	documentoPersonalizado,
	interesse,
	negociacao,
	notificacao,
	preAnalise,
	preferenciaNotificacao,
	processoCaixa,
	retornoCaixa,
	usuario,
} from '@shared/db/drizzle/schema'
import { caminhoNoHub, emailDaNotificacao } from '@shared/notificacao/email'
import { avisadosDaCorrecao } from '@shared/notificacao/regras'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCorrespondente,
	EMPREENDIMENTO_ID,
	NEGOCIACAO_ID,
	OUTRO_CORRETOR,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'
import { asc, eq } from 'drizzle-orm'

const corretor: ExecutionContext = {
	usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } satisfies AuthenticatedUser,
}
const correspondente: ExecutionContext = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const admin: ExecutionContext = {
	usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.GERENTE },
}
/** A gerente no modo corretor (task 118, passo 3): o papel efetivo é CORRETOR, e o real, GERENTE. */
const gerenteNoModo: ExecutionContext = {
	usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.CORRETOR, papelReal: Papel.GERENTE },
}

/** A troca da pré-análise de quem não tinha nem ficou com acesso (task 106.5): não avisa ninguém. */
const SEM_PRE_ANALISE = { correspondenteAntes: null, correspondenteDepois: null }

/** Grava o evento como o `Handler` grava: na transação de uma ação, e devolve os ids pendentes. */
function gravar(
	acao: string,
	entidade: string,
	entidadeId: string,
	dados: Record<string, unknown>,
	ctx: ExecutionContext,
	publico = false,
): Promise<string[]> {
	return db.transaction(tx =>
		gravarEventos([{ acao, entidade, entidadeId, clienteId: CLIENTE_ID, dados }], ctx, publico, tx),
	)
}

function notificacoes() {
	return db.select().from(notificacao).orderBy(asc(notificacao.destinatarioId))
}

async function semearDocumento(negociacaoId: string | null): Promise<string> {
	const id = randomUUID()
	await db.insert(documento).values({
		id,
		clienteId: CLIENTE_ID,
		negociacaoId,
		tipo: 'COMPROVANTE_RESIDENCIA',
		origem: negociacaoId ? 'WHATSAPP' : 'APP',
		situacao: 'AGUARDANDO_REVISAO',
		nomeArquivo: 'comprovante.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1000,
		anexadoPor: negociacaoId ? CORRETOR_ID : null,
	})
	return id
}

async function semearProcesso(): Promise<string> {
	const id = randomUUID()
	await db.insert(processoCaixa).values({
		id,
		negociacaoId: NEGOCIACAO_ID,
		etapa: 'EM_ANALISE',
		abertoPor: CORRESPONDENTE_ID,
	})
	return id
}

describe('notificação · derivada do evento de auditoria', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		await semearCliente()
		await db.update(cliente).set({ nome: 'Thiago Souza' }).where(eq(cliente.id, CLIENTE_ID))
		await semearNegociacao(await semearUnidade(randomUUID()))
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	describe('solicitação administrativa', () => {
		const dados = { tipo: 'CANCELAMENTO', estado: 'PENDENTE' }

		it('avisa os administradores gerais, não quem pediu', async () => {
			const pendentes = await gravar('abrir_solicitacao', 'solicitacao', randomUUID(), dados, corretor)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[ADMIN_ID, 'SOLICITACAO_ADMINISTRATIVA']])
			expect(linhas[0]?.titulo).toBe('Solicitação ao Gerente')
			expect(linhas[0]?.descricao).toBe('Corretor de Teste pediu cancelamento para Thiago Souza')
			expect(linhas[0]?.clienteId).toBe(CLIENTE_ID)
			expect(pendentes).toEqual([linhas[0]?.id as string])
		})

		it('não avisa quem agiu, mesmo sendo destinatário', async () => {
			await gravar('abrir_solicitacao', 'solicitacao', randomUUID(), dados, admin)
			expect(await notificacoes()).toEqual([])
		})

		it('não avisa usuário inativo', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, ADMIN_ID))
			await gravar('abrir_solicitacao', 'solicitacao', randomUUID(), dados, corretor)
			expect(await notificacoes()).toEqual([])
		})

		/** Task 59: a API nova pode subir antes da 0048, com a linha do Gerente ainda `DONO`. */
		it('avisa o Gerente cuja linha ainda diz DONO', async () => {
			await db.update(usuario).set({ papel: 'DONO' }).where(eq(usuario.id, ADMIN_ID))
			await gravar('abrir_solicitacao', 'solicitacao', randomUUID(), dados, corretor)
			expect((await notificacoes()).map(l => l.destinatarioId)).toEqual([ADMIN_ID])
		})
	})

	describe('condução direta (fase 1A)', () => {
		it('o aviso de desistência chega aos administradores gerais e abre a negociação', async () => {
			await gravar(
				'avisar_desistencia',
				'negociacao',
				NEGOCIACAO_ID,
				{ etapa: 'CONTRATO_ASSINADO', motivo: 'cliente perdeu o emprego' },
				corretor,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[ADMIN_ID, 'DESISTENCIA_AVISADA']])
			expect(linhas[0]).toMatchObject({
				titulo: 'Cliente quer desistir',
				descricao: 'Corretor de Teste avisou que Thiago Souza quer desistir: cliente perdeu o emprego',
				entidade: 'negociacao',
				entidadeId: NEGOCIACAO_ID,
				clienteId: CLIENTE_ID,
			})
		})

		it('o cancelamento que encerrou um processo avisa o correspondente, e leva ao processo', async () => {
			await db
				.update(negociacao)
				.set({ correspondenteId: CORRESPONDENTE_ID })
				.where(eq(negociacao.id, NEGOCIACAO_ID))
			const processoId = randomUUID()

			await gravar(
				'cancelar_negociacao',
				'negociacao',
				NEGOCIACAO_ID,
				{ de: 'FINANCIAMENTO_EM_ANDAMENTO', para: 'CANCELADA', motivo: 'cliente desistiu', processoId },
				corretor,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRESPONDENTE_ID, 'NEGOCIACAO_CANCELADA'],
			])
			expect(linhas[0]).toMatchObject({
				titulo: 'Negociação cancelada',
				descricao: 'Thiago Souza · processo de financiamento cancelado',
				entidade: 'processo_caixa',
				entidadeId: processoId,
			})
		})

		/** Task 35: o Gerente manteve a venda depois do aviso; o corretor que avisou fica sabendo que ela segue. */
		it('a venda mantida avisa o corretor da negociação, com o combinado, e leva à negociação', async () => {
			await gravar(
				'manter_venda',
				'negociacao',
				NEGOCIACAO_ID,
				{ etapa: 'CONTRATO_ASSINADO', motivo: 'renegociamos a entrada', avisoId: crypto.randomUUID() },
				admin,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[CORRETOR_ID, 'DESISTENCIA_AVISADA']])
			expect(linhas[0]).toMatchObject({
				titulo: 'Venda mantida',
				descricao: 'Admin Geral de Teste manteve a venda de Thiago Souza: renegociamos a entrada',
				entidade: 'negociacao',
				entidadeId: NEGOCIACAO_ID,
			})
		})

		it('corretor inativo não recebe a venda mantida, e ninguém recebe no lugar dele', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			await gravar(
				'manter_venda',
				'negociacao',
				NEGOCIACAO_ID,
				{ etapa: 'CONTRATO_ASSINADO', motivo: 'renegociamos a entrada', avisoId: crypto.randomUUID() },
				admin,
			)
			expect(await notificacoes()).toHaveLength(0)
		})

		it('o Gerente cancelando depois do contrato assinado avisa o corretor, e leva à negociação', async () => {
			await gravar(
				'cancelar_negociacao',
				'negociacao',
				NEGOCIACAO_ID,
				{ de: 'CONTRATO_ASSINADO', para: 'CANCELADA', motivo: 'cliente desistiu', processoId: null },
				admin,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[CORRETOR_ID, 'NEGOCIACAO_CANCELADA']])
			expect(linhas[0]).toMatchObject({
				titulo: 'Negociação cancelada',
				descricao: 'Admin Geral de Teste cancelou a venda de Thiago Souza: cliente desistiu',
				entidade: 'negociacao',
				entidadeId: NEGOCIACAO_ID,
			})
		})

		it('no mesmo cancelamento, cada destinatário vai ao seu alvo', async () => {
			await db
				.update(negociacao)
				.set({ correspondenteId: CORRESPONDENTE_ID })
				.where(eq(negociacao.id, NEGOCIACAO_ID))
			const processoId = randomUUID()

			await gravar(
				'cancelar_negociacao',
				'negociacao',
				NEGOCIACAO_ID,
				{ de: 'CONTRATO_ASSINADO', para: 'CANCELADA', motivo: 'cliente desistiu', processoId },
				admin,
			)

			const linhas = await notificacoes()
			const alvos = new Map(linhas.map(l => [l.destinatarioId, [l.entidade, l.entidadeId]]))
			expect(linhas).toHaveLength(2)
			expect(alvos.get(CORRESPONDENTE_ID)).toEqual(['processo_caixa', processoId])
			expect(alvos.get(CORRETOR_ID)).toEqual(['negociacao', NEGOCIACAO_ID])
		})

		it('corretor inativo não recebe o aviso do Gerente', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))

			await gravar(
				'cancelar_negociacao',
				'negociacao',
				NEGOCIACAO_ID,
				{ de: 'CONTRATO_ASSINADO', para: 'CANCELADA', motivo: 'cliente desistiu', processoId: null },
				admin,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => l.destinatarioId)).not.toContain(CORRETOR_ID)
		})

		it('cancelamento sem processo encerrado não avisa ninguém', async () => {
			await db
				.update(negociacao)
				.set({ correspondenteId: CORRESPONDENTE_ID })
				.where(eq(negociacao.id, NEGOCIACAO_ID))

			await gravar(
				'cancelar_negociacao',
				'negociacao',
				NEGOCIACAO_ID,
				{ de: 'INICIADA', para: 'CANCELADA', motivo: 'cliente desistiu', processoId: null },
				corretor,
			)

			expect(await notificacoes()).toEqual([])
		})
	})

	it('interesse novo avisa o corretor do interesse, com a unidade', async () => {
		const [interesse] = await db.select({ id: negociacao.interesseId }).from(negociacao)
		await gravar(
			'registrar_interesse',
			'interesse',
			interesse?.id as string,
			{ unidadeId: randomUUID(), empreendimentoId: null, preferenciaAndar: null, estado: 'ABERTO' },
			{ clienteId: CLIENTE_ID },
			true,
		)

		const [linha] = await notificacoes()
		expect(linha?.destinatarioId).toBe(CORRETOR_ID)
		expect(linha?.tipo).toBe('INTERESSE_NOVO')
		expect(linha?.descricao).toBe('Thiago Souza · Parque das Flores · A · 101')
	})

	/** Task 93 (reunião de 08/10): o interesse novo aponta o empreendimento e a preferência de andar. */
	it('interesse novo sem unidade descreve o empreendimento e a preferência', async () => {
		const id = randomUUID()
		await db.insert(interesse).values({
			id,
			clienteId: CLIENTE_ID,
			empreendimentoId: EMPREENDIMENTO_ID,
			preferenciaAndar: 'TERREO',
			corretorId: CORRETOR_ID,
			estado: 'NAO_SELECIONADO',
			encerradoEm: new Date(),
		})
		await gravar(
			'registrar_interesse',
			'interesse',
			id,
			{
				unidadeId: null,
				empreendimentoId: EMPREENDIMENTO_ID,
				preferenciaAndar: 'TERREO',
				estado: 'RECEBIDO',
			},
			{ clienteId: CLIENTE_ID },
			true,
		)

		const [linha] = await notificacoes()
		expect(linha?.tipo).toBe('INTERESSE_NOVO')
		expect(linha?.descricao).toBe('Thiago Souza · Parque das Flores · térreo')
	})

	it('interesse de corretor inativo vai para os administradores', async () => {
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
		const [interesse] = await db.select({ id: negociacao.interesseId }).from(negociacao)
		await gravar(
			'registrar_interesse',
			'interesse',
			interesse?.id as string,
			{ unidadeId: randomUUID(), empreendimentoId: null, preferenciaAndar: null, estado: 'ABERTO' },
			{ clienteId: CLIENTE_ID },
			true,
		)

		const linhas = await notificacoes()
		expect(linhas.map(l => l.destinatarioId)).toEqual([ADMIN_ID])
	})

	describe('conformidade', () => {
		it('não está em conformidade, passada ao corretor, vira pendência dele', async () => {
			const processo = await semearProcesso()
			await gravar(
				'registrar_retorno',
				'processo_caixa',
				processo,
				{ tipoRetorno: 'INCONFORMIDADE', abrePendencia: true, etapa: 'INCONFORME' },
				correspondente,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRETOR_ID, 'PENDENCIA_DO_CORRESPONDENTE'],
			])
			expect(linhas[0]?.titulo).toBe('Não está em conformidade')
			expect(linhas[0]?.descricao).toBe('Thiago Souza · o correspondente pediu correção')
		})

		/**
		 * Task 43: o aviso da conformidade abria `processo_caixa`, e o e-mail do corretor (e do Gerente de
		 * reserva) caía em `/dwhub`, porque a C02 é do correspondente. Agora abre a negociação, como o da
		 * simulação pronta.
		 */
		for (const [caso, dados, inativo] of [
			['conformidade', { tipoRetorno: 'CONFORMIDADE', abrePendencia: false, etapa: 'CONFORME' }, false],
			[
				'correção passada ao corretor',
				{ tipoRetorno: 'INCONFORMIDADE', abrePendencia: true, etapa: 'INCONFORME' },
				false,
			],
			[
				'corretor inativo, o Gerente recebe',
				{ tipoRetorno: 'CONFORMIDADE', abrePendencia: false, etapa: 'CONFORME' },
				true,
			],
		] as const)
			it(`o aviso do corretor abre a negociação (${caso})`, async () => {
				if (inativo) await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
				const processo = await semearProcesso()
				await gravar('registrar_retorno', 'processo_caixa', processo, dados, correspondente)

				const [linha] = await notificacoes()
				expect(linha?.destinatarioId).toBe(inativo ? ADMIN_ID : CORRETOR_ID)
				expect(linha).toMatchObject({ entidade: 'negociacao', entidadeId: NEGOCIACAO_ID })
				const papel = inativo ? Papel.GERENTE : Papel.CORRETOR
				expect(caminhoNoHub(linha as Parameters<typeof caminhoNoHub>[0], papel)).toBe(
					`/dwhub/negociacoes/${NEGOCIACAO_ID}`,
				)
			})

		it('com o financeiro aberto, o do corretor abre a negociação e o do financeiro segue na fila', async () => {
			const financeiro = await criarCorrespondente({ papel: 'FINANCEIRO', nome: 'Fernanda' })
			const processo = await semearProcesso()
			const financeiroId = randomUUID()
			await gravar(
				'registrar_retorno',
				'processo_caixa',
				processo,
				{ tipoRetorno: 'CONFORMIDADE', abrePendencia: false, etapa: 'CONFORME', financeiroId },
				correspondente,
			)

			const linhas = await notificacoes()
			expect(linhas.find(l => l.destinatarioId === CORRETOR_ID)).toMatchObject({
				entidade: 'negociacao',
				entidadeId: NEGOCIACAO_ID,
			})
			expect(linhas.find(l => l.destinatarioId === financeiro.id)).toMatchObject({
				entidade: 'financeiro',
				entidadeId: financeiroId,
			})
		})

		it('não está em conformidade que o correspondente resolve não avisa ninguém', async () => {
			const processo = await semearProcesso()
			await gravar(
				'registrar_retorno',
				'processo_caixa',
				processo,
				{ tipoRetorno: 'INCONFORMIDADE', abrePendencia: false, etapa: 'INCONFORME' },
				correspondente,
			)

			expect(await notificacoes()).toEqual([])
		})

		it('corretor inativo: o retorno vai para os administradores', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			const processo = await semearProcesso()
			await gravar(
				'registrar_retorno',
				'processo_caixa',
				processo,
				{ tipoRetorno: 'INCONFORMIDADE', abrePendencia: true, etapa: 'INCONFORME' },
				correspondente,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[ADMIN_ID, 'PENDENCIA_DO_CORRESPONDENTE']])
		})

		it('em conformidade avisa o corretor', async () => {
			const processo = await semearProcesso()
			await gravar(
				'registrar_retorno',
				'processo_caixa',
				processo,
				{ tipoRetorno: 'CONFORMIDADE', abrePendencia: false, etapa: 'CONFORME' },
				correspondente,
			)

			const [linha] = await notificacoes()
			expect(linha?.tipo).toBe('RETORNO_DA_CAIXA')
			expect(linha?.titulo).toBe('Em conformidade')
			expect(linha?.descricao).toBe('Thiago Souza · Parque das Flores · A · 101')
		})

		/**
		 * Task 69: a conformidade que abre o financeiro (task 68, `financeiroId` no evento) avisa quem o
		 * registra: quem tem o papel financeiro; sem nenhum ativo, os Gerentes, que também registram. O
		 * corretor segue com o aviso dele. O alvo é o financeiro, e o e-mail leva à fila.
		 */
		it('em conformidade com financeiro aberto avisa também quem registra o financeiro', async () => {
			const financeiro = await criarCorrespondente({ papel: 'FINANCEIRO', nome: 'Fernanda' })
			await criarCorrespondente({ papel: 'FINANCEIRO', ativo: false })
			const processo = await semearProcesso()
			const financeiroId = randomUUID()
			await gravar(
				'registrar_retorno',
				'processo_caixa',
				processo,
				{ tipoRetorno: 'CONFORMIDADE', abrePendencia: false, etapa: 'CONFORME', financeiroId },
				correspondente,
			)

			const linhas = await notificacoes()
			const doFinanceiro = linhas.find(l => l.destinatarioId === financeiro.id)
			expect(linhas.map(l => l.destinatarioId).sort()).toEqual([CORRETOR_ID, financeiro.id].sort())
			expect(doFinanceiro).toMatchObject({
				tipo: 'RETORNO_DA_CAIXA',
				titulo: 'Venda pronta para o financeiro',
				descricao: 'Thiago Souza · Parque das Flores · A · 101',
				entidade: 'financeiro',
				entidadeId: financeiroId,
			})
		})

		it('sem financeiro ativo, o aviso do financeiro vai aos Gerentes', async () => {
			const processo = await semearProcesso()
			await gravar(
				'registrar_retorno',
				'processo_caixa',
				processo,
				{ tipoRetorno: 'CONFORMIDADE', abrePendencia: false, etapa: 'CONFORME', financeiroId: randomUUID() },
				correspondente,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.titulo]).sort()).toEqual(
				[
					[CORRETOR_ID, 'Em conformidade'],
					[ADMIN_ID, 'Venda pronta para o financeiro'],
				].sort(),
			)
		})

		/**
		 * Corretor inativo e nenhum financeiro ativo: os dois avisos caem nos Gerentes, e quem recebe os
		 * dois fica com o do financeiro — o que leva à fila, onde está o trabalho dele (review da #190).
		 */
		it('corretor inativo e sem financeiro ativo: os Gerentes recebem o aviso do financeiro', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			const processo = await semearProcesso()
			const financeiroId = randomUUID()
			await gravar(
				'registrar_retorno',
				'processo_caixa',
				processo,
				{ tipoRetorno: 'CONFORMIDADE', abrePendencia: false, etapa: 'CONFORME', financeiroId },
				correspondente,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.titulo, l.entidade, l.entidadeId])).toEqual([
				[ADMIN_ID, 'Venda pronta para o financeiro', 'financeiro', financeiroId],
			])
		})

		it('a conformidade que não abriu financeiro (a negociação já tinha) não avisa de novo', async () => {
			await criarCorrespondente({ papel: 'FINANCEIRO' })
			const processo = await semearProcesso()
			await gravar(
				'registrar_retorno',
				'processo_caixa',
				processo,
				{ tipoRetorno: 'CONFORMIDADE', abrePendencia: false, etapa: 'CONFORME' },
				correspondente,
			)

			expect((await notificacoes()).map(l => l.destinatarioId)).toEqual([CORRETOR_ID])
		})
	})

	/**
	 * Anexo B, item 36: o "Corrigido" do corretor não avisava ninguém, e o processo ficava parado em
	 * INCONFORME esperando o correspondente reenviar sem que ele soubesse.
	 */
	describe('correção feita pelo corretor', () => {
		const correcao = async (processoId: string, resolvida: boolean) => {
			const id = randomUUID()
			await db.insert(retornoCaixa).values({
				id,
				processoId,
				tipo: 'INCONFORMIDADE',
				abrePendencia: true,
				descricao: 'Falta o contracheque',
				recebidoEm: new Date(),
				registradoPor: CORRESPONDENTE_ID,
				resolvidoEm: resolvida ? new Date() : null,
				resolvidoPor: resolvida ? CORRETOR_ID : null,
			})
			return id
		}
		const inconforme = async () => {
			await db
				.update(negociacao)
				.set({ correspondenteId: CORRESPONDENTE_ID })
				.where(eq(negociacao.id, NEGOCIACAO_ID))
			const processo = await semearProcesso()
			await db.update(processoCaixa).set({ etapa: 'INCONFORME' }).where(eq(processoCaixa.id, processo))
			return processo
		}
		const resolver = (processo: string, retornoId: string, ctx: ExecutionContext) =>
			gravar('resolver_pendencia', 'processo_caixa', processo, { retornoId, etapa: 'INCONFORME' }, ctx)

		it('a última correção resolvida avisa o correspondente que pode reenviar', async () => {
			const processo = await inconforme()
			const retorno = await correcao(processo, true)
			await resolver(processo, retorno, corretor)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.entidade, l.entidadeId])).toEqual([
				[CORRESPONDENTE_ID, 'RETORNO_DA_CAIXA', 'processo_caixa', processo],
			])
			expect(linhas[0]?.titulo).toBe('Correção feita pelo corretor')
			expect(linhas[0]?.descricao).toBe('Thiago Souza · pronto para reenviar à análise')
		})

		it('com outra correção ainda com o corretor, o aviso diz quantas faltam', async () => {
			const processo = await inconforme()
			const retorno = await correcao(processo, true)
			await correcao(processo, false)
			await resolver(processo, retorno, corretor)

			const [linha] = await notificacoes()
			expect(linha?.destinatarioId).toBe(CORRESPONDENTE_ID)
			expect(linha?.descricao).toBe('Thiago Souza · ainda falta 1 correção com o corretor')
		})

		/**
		 * Revisão da varredura do correspondente: antes da recusa (CORRECAO_EM_ABERTO), a conformidade
		 * passava por cima da correção aberta, e essas linhas continuam abertas num processo CONFORME.
		 * Marcá-las não deixa nada para reenviar: "pronto para reenviar à análise" mandaria o
		 * correspondente a um processo encerrado.
		 */
		it('correção antiga de processo que não está inconforme não avisa', async () => {
			const processo = await inconforme()
			await db
				.update(processoCaixa)
				.set({ etapa: 'CONFORME', encerradoEm: new Date() })
				.where(eq(processoCaixa.id, processo))
			const retorno = await correcao(processo, true)
			await gravar(
				'resolver_pendencia',
				'processo_caixa',
				processo,
				{ retornoId: retorno, etapa: 'CONFORME' },
				corretor,
			)

			expect(await notificacoes()).toEqual([])
		})

		it('o correspondente que marca a correção ele mesmo não é avisado', async () => {
			const processo = await inconforme()
			const retorno = await correcao(processo, true)
			await resolver(processo, retorno, correspondente)

			expect(await notificacoes()).toEqual([])
		})
	})

	describe('simulação pronta (spec da simulação por PDF, decisão 10)', () => {
		const registrar = (processo: string) =>
			gravar(
				'registrar_simulacao',
				'processo_caixa',
				processo,
				{ etapa: 'SIMULACAO', comPdf: true },
				correspondente,
			)

		it('avisa o corretor da negociação, e leva à negociação — ele não abre a C02', async () => {
			const processo = await semearProcesso()
			await registrar(processo)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[CORRETOR_ID, 'SIMULACAO_PRONTA']])
			expect(linhas[0]).toMatchObject({
				titulo: 'Simulação pronta',
				descricao: 'Thiago Souza · Parque das Flores · A · 101',
				entidade: 'negociacao',
				entidadeId: NEGOCIACAO_ID,
				clienteId: CLIENTE_ID,
			})
		})

		/** Task 66: o corretor simula na carteira dele, e não é avisado do que ele mesmo fez. */
		it('registrada pelo próprio corretor, não avisa ninguém', async () => {
			await gravar(
				'registrar_simulacao',
				'processo_caixa',
				await semearProcesso(),
				{ etapa: 'SIMULACAO', comPdf: true },
				corretor,
			)
			expect(await notificacoes()).toEqual([])
		})

		it('toda simulação registrada avisa de novo', async () => {
			const processo = await semearProcesso()
			await registrar(processo)
			await registrar(processo)
			expect(await notificacoes()).toHaveLength(2)
		})

		it('corretor inativo: vai para os administradores', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			await registrar(await semearProcesso())
			expect((await notificacoes()).map(l => [l.destinatarioId, l.tipo])).toEqual([
				[ADMIN_ID, 'SIMULACAO_PRONTA'],
			])
		})

		it('o e-mail leva só o título: nem o nome do cliente nem a unidade', async () => {
			await registrar(await semearProcesso())
			const [linha] = await notificacoes()
			const { html, assunto } = emailDaNotificacao('corretor@dw.com', linha?.titulo as string)
			expect(`${assunto} ${html}`).toContain('Simulação pronta')
			expect(`${assunto} ${html}`).not.toContain('Thiago')
			expect(`${assunto} ${html}`).not.toContain('Parque das Flores')
		})
	})

	/**
	 * Task 88 (reunião de 08/10): o corretor registrou o assinado subindo o PDF. O correspondente é quem
	 * manda ao banco: o aviso vai para ele e abre o processo (a C02). O registro do próprio
	 * correspondente, sem arquivo, não avisa ninguém.
	 */
	describe('formulário assinado pelo corretor', () => {
		const registrar = (processo: string, comArquivo: boolean, ctx: ExecutionContext) =>
			gravar(
				'registrar_assinado_recebido',
				'processo_caixa',
				processo,
				{ etapa: 'AGUARDANDO_ASSINATURA', comArquivo },
				ctx,
			)
		const comCorrespondente = () =>
			db
				.update(negociacao)
				.set({ correspondenteId: CORRESPONDENTE_ID })
				.where(eq(negociacao.id, NEGOCIACAO_ID))

		it('com o PDF, avisa o correspondente da negociação e leva ao processo', async () => {
			await comCorrespondente()
			const processo = await semearProcesso()
			await registrar(processo, true, corretor)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR'],
			])
			expect(linhas[0]).toMatchObject({
				titulo: 'Formulário assinado recebido',
				descricao: 'Thiago Souza · o corretor anexou o PDF assinado',
				entidade: 'processo_caixa',
				entidadeId: processo,
			})
		})

		it('o registro do correspondente, sem arquivo, não avisa ninguém', async () => {
			await comCorrespondente()
			await registrar(await semearProcesso(), false, correspondente)
			expect(await notificacoes()).toEqual([])
		})

		it('correspondente inativo: vai para os administradores', async () => {
			await comCorrespondente()
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			await registrar(await semearProcesso(), true, corretor)
			expect((await notificacoes()).map(l => [l.destinatarioId, l.tipo])).toEqual([
				[ADMIN_ID, 'DOCUMENTO_PARA_REVISAR'],
			])
		})
	})

	describe('documento para revisar', () => {
		const dados = { tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'AGUARDANDO_REVISAO' }

		it('vai para o correspondente da negociação', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('confirmar_anexo', 'documento', doc, dados, corretor)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR'],
			])
			expect(linhas[0]?.descricao).toBe(
				'Comprovante de residência de Thiago Souza, anexado por Corretor de Teste',
			)
		})

		/** Fase 1D: a sinalização "documentação anexada" é que entrega a leva ao correspondente. */
		it('documento da negociação ainda sem correspondente espera a sinalização: ninguém é avisado', async () => {
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('confirmar_anexo', 'documento', doc, dados, corretor)

			expect(await notificacoes()).toEqual([])
		})

		it('correspondente inativo não deixa o documento sem revisor: vai para os administradores', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('confirmar_anexo', 'documento', doc, dados, corretor)

			const linhas = await notificacoes()
			expect(linhas.map(l => l.destinatarioId)).toEqual([ADMIN_ID])
		})

		it('o envio do app na negociação (task 31) avisa o correspondente, como o anexo do Hub', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar(
				'confirmar_documento_da_leva',
				'documento',
				doc,
				{ ...dados, retomada: false },
				{ clienteId: CLIENTE_ID },
				true,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR'],
			])
			expect(linhas[0]?.descricao).toBe('Comprovante de residência de Thiago Souza, enviado pelo cliente')
		})

		it('a confirmação repetida do app não avisa de novo', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar(
				'confirmar_documento_da_leva',
				'documento',
				doc,
				{ ...dados, retomada: true },
				{ clienteId: CLIENTE_ID },
				true,
			)

			expect(await notificacoes()).toEqual([])
		})

		it('sem negociação, vai para o correspondente da negociação ativa do cliente', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const doc = await semearDocumento(null)
			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{ ...dados, retomada: false },
				{ clienteId: CLIENTE_ID },
				true,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR'],
			])
			expect(linhas[0]?.descricao).toBe('Comprovante de residência de Thiago Souza, enviado pelo cliente')
		})

		it('sem negociação e com a do cliente encerrada, o documento espera: ninguém é avisado', async () => {
			await db.update(negociacao).set({
				correspondenteId: CORRESPONDENTE_ID,
				etapa: 'CANCELADA',
				encerradaEm: new Date(),
				acessoCorretorAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
				motivoEncerramento: 'cliente desistiu',
			})
			const doc = await semearDocumento(null)
			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{ ...dados, retomada: false },
				{ clienteId: CLIENTE_ID },
				true,
			)

			const linhas = await notificacoes()
			expect(linhas).toEqual([])
		})

		it('sem negociação e sem correspondente na ativa, o documento espera: ninguém é avisado', async () => {
			const doc = await semearDocumento(null)
			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{ ...dados, retomada: false },
				{ clienteId: CLIENTE_ID },
				true,
			)

			expect(await notificacoes()).toEqual([])
		})

		it('pedido repetido não avisa de novo', async () => {
			const doc = await semearDocumento(null)
			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{ ...dados, retomada: true },
				{ clienteId: CLIENTE_ID },
				true,
			)
			expect(await notificacoes()).toEqual([])
		})
	})

	/**
	 * O "Solicitar correção" da C03 promete "o corretor é avisado na hora". Usa o tipo
	 * `PENDENCIA_DO_CORRESPONDENTE`, o mesmo da exigência da Caixa: é tarefa do corretor que veio
	 * do correspondente.
	 */
	describe('correção pedida pelo correspondente', () => {
		const dados = {
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivo: 'Ilegível na parte do endereço.',
		}

		it('avisa o corretor da negociação, com o motivo', async () => {
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('devolver_documento', 'documento', doc, dados, correspondente)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRETOR_ID, 'PENDENCIA_DO_CORRESPONDENTE'],
			])
			expect(linhas[0]?.titulo).toBe('Correção de documento solicitada')
			expect(linhas[0]?.descricao).toBe(
				'Comprovante de residência de Thiago Souza · Ilegível na parte do endereço.',
			)
			// Leva à B09 do cliente, onde a correção aparece — não ao documento solto.
			expect([linhas[0]?.entidade, linhas[0]?.entidadeId]).toEqual(['cliente', CLIENTE_ID])
		})

		/** Um dono só no onboarding: o corretor da negociação ativa, mesmo com a carteira noutro nome. */
		it('documento do onboarding avisa o corretor da negociação ativa, não o da carteira', async () => {
			await db.update(cliente).set({ corretorId: OUTRO_CORRETOR }).where(eq(cliente.id, CLIENTE_ID))
			const doc = await semearDocumento(null)
			await gravar('devolver_documento', 'documento', doc, dados, correspondente)

			const linhas = await notificacoes()
			expect(linhas.map(l => l.destinatarioId)).toEqual([CORRETOR_ID])
		})

		/**
		 * Task 106.5, E-10: sem negociação ativa, o documento do onboarding é da pré-análise, e quem fala com o
		 * cliente é o corretor da carteira. Sem corretor na carteira (o cliente do app sem link), ninguém é avisado.
		 */
		it('documento do onboarding sem negociação ativa avisa o corretor da carteira, se houver', async () => {
			await db.update(cliente).set({ corretorId: OUTRO_CORRETOR }).where(eq(cliente.id, CLIENTE_ID))
			await db.update(negociacao).set({
				etapa: 'CANCELADA',
				encerradaEm: new Date(),
				acessoCorretorAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
				motivoEncerramento: 'cliente desistiu',
			})
			const doc = await semearDocumento(null)
			await gravar('devolver_documento', 'documento', doc, dados, correspondente)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.entidade])).toEqual([
				[OUTRO_CORRETOR, 'PENDENCIA_DO_CORRESPONDENTE', 'cliente'],
			])

			await truncar(['notificacao'])
			await db.update(cliente).set({ corretorId: null }).where(eq(cliente.id, CLIENTE_ID))
			await gravar('devolver_documento', 'documento', doc, dados, correspondente)
			expect(await notificacoes()).toEqual([])
		})

		it('corretor inativo: vai para os administradores', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('devolver_documento', 'documento', doc, dados, correspondente)

			const linhas = await notificacoes()
			expect(linhas.map(l => l.destinatarioId)).toEqual([ADMIN_ID])
		})
	})

	/**
	 * Task 89: o pedido de documento personalizado é tarefa do corretor, que fala com o cliente. O nome e
	 * a descrição vêm da vaga; o evento não os leva.
	 */
	describe('documento pedido', () => {
		const semearVaga = async () => {
			const id = randomUUID()
			await db.insert(documentoPersonalizado).values({
				id,
				clienteId: CLIENTE_ID,
				negociacaoId: NEGOCIACAO_ID,
				nome: 'Declaração do empregador',
				descricao: 'Com o salário de setembro',
				criadoPor: CORRESPONDENTE_ID,
			})
			return id
		}

		it('o correspondente pede: avisa o corretor da negociação, com o nome e a descrição', async () => {
			const vaga = await semearVaga()
			await gravar(
				'pedir_documento_personalizado',
				'documento_personalizado',
				vaga,
				{ negociacaoId: NEGOCIACAO_ID },
				correspondente,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.titulo])).toEqual([
				[CORRETOR_ID, 'PENDENCIA_DO_CORRESPONDENTE', 'Documento pedido'],
			])
			expect(linhas[0]?.descricao).toBe(
				'Declaração do empregador de Thiago Souza · Com o salário de setembro',
			)
			expect([linhas[0]?.entidade, linhas[0]?.entidadeId]).toEqual(['cliente', CLIENTE_ID])
		})

		it('o próprio corretor pede: ninguém é avisado', async () => {
			const vaga = await semearVaga()
			await gravar(
				'pedir_documento_personalizado',
				'documento_personalizado',
				vaga,
				{ negociacaoId: NEGOCIACAO_ID },
				corretor,
			)

			expect(await notificacoes()).toEqual([])
		})
	})

	describe('documentação anexada (fase 1D)', () => {
		it('avisa o correspondente atribuído, e leva ao processo', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const processoId = await semearProcesso()

			await gravar(
				'sinalizar_documentacao_anexada',
				'negociacao',
				NEGOCIACAO_ID,
				{ processoId, correspondenteId: CORRESPONDENTE_ID, atribuido: true, preAnalise: SEM_PRE_ANALISE },
				corretor,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.entidade, l.entidadeId])).toEqual([
				[CORRESPONDENTE_ID, 'PROCESSO_ATRIBUIDO', 'processo_caixa', processoId],
			])
			expect(linhas[0]).toMatchObject({
				titulo: 'Processo novo',
				descricao: 'Thiago Souza · documentação anexada por Corretor de Teste',
				clienteId: CLIENTE_ID,
			})
		})

		it('correspondente inativo: vai para os administradores', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			const processoId = await semearProcesso()

			await gravar(
				'sinalizar_documentacao_anexada',
				'negociacao',
				NEGOCIACAO_ID,
				{ processoId, correspondenteId: CORRESPONDENTE_ID, atribuido: false, preAnalise: SEM_PRE_ANALISE },
				corretor,
			)

			expect((await notificacoes()).map(l => l.destinatarioId)).toEqual([ADMIN_ID])
		})
	})

	/**
	 * Task 106.5, E-10 e E-3b (C-E15): a troca do correspondente da pré-análise avisa o novo, que abre o documento
	 * aguardando (a C03); a órfã que nasce avisa os Gerentes, que atribuem na ficha do cliente (a atribuição do
	 * Gerente avisa o escolhido, C-E19). A repetição e a reavaliação sem troca não avisam, e o reenvio que reabre com o
	 * mesmo correspondente avisa uma vez só.
	 */
	describe('pré-análise (task 106.5)', () => {
		const JORNADA = randomUUID()
		const comoCliente: ExecutionContext = { clienteId: CLIENTE_ID }
		const ORFA_NOVA = { correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: true }
		const preAnaliseAberta = (correspondenteId: string | null) =>
			db
				.insert(preAnalise)
				.values({ id: randomUUID(), clienteId: CLIENTE_ID, correspondenteId, abertaEm: new Date() })
		const enviar = (troca?: object) =>
			gravar(
				'enviar_para_analise',
				'jornada',
				JORNADA,
				troca ? { repetida: false, preAnalise: troca } : { repetida: true },
				comoCliente,
				true,
			)

		it('o envio que dá a pré-análise a um correspondente o avisa, e o aviso abre o documento aguardando', async () => {
			const doc = await semearDocumento(null)
			await preAnaliseAberta(CORRESPONDENTE_ID)

			await enviar({ correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID })

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.entidade, l.entidadeId])).toEqual([
				[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR', 'documento', doc],
			])
			expect(linhas[0]).toMatchObject({
				titulo: 'Pré-análise para você',
				descricao: 'Thiago Souza mandou os documentos pelo app: analise antes da negociação',
				clienteId: CLIENTE_ID,
			})
		})

		it('o envio repetido e a reavaliação sem troca não avisam', async () => {
			await semearDocumento(null)
			await preAnaliseAberta(CORRESPONDENTE_ID)

			await enviar()
			await gravar(
				'conferir_documento_da_pre_aprovacao',
				'documento',
				randomUUID(),
				{
					tipo: 'RG_CPF',
					situacao: 'AGUARDANDO_REVISAO',
					desfecho: null,
					preAnalise: { correspondenteAntes: CORRESPONDENTE_ID, correspondenteDepois: CORRESPONDENTE_ID },
				},
				corretor,
			)
			// a encerrada (X → ninguém) também não avisa: quem perde o acesso não tem o que revisar
			await gravar(
				'recusar_pre_aprovacao',
				'jornada',
				JORNADA,
				{
					motivo: 'Renda',
					preAnalise: { correspondenteAntes: CORRESPONDENTE_ID, correspondenteDepois: null },
				},
				admin,
			)

			expect(await notificacoes()).toEqual([])
		})

		it('a órfã que nasce avisa os Gerentes, e leva à ficha do cliente', async () => {
			await semearDocumento(null)
			await preAnaliseAberta(null)

			await enviar(ORFA_NOVA)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.entidade, l.entidadeId])).toEqual([
				[ADMIN_ID, 'SOLICITACAO_ADMINISTRATIVA', 'cliente', CLIENTE_ID],
			])
			expect(linhas[0]).toMatchObject({
				titulo: 'Pré-análise sem correspondente',
				descricao: 'Pré-análise de Thiago Souza sem correspondente: atribua na ficha do cliente.',
			})
		})

		it('a atribuição do Gerente avisa o escolhido, e o aviso abre o documento aguardando', async () => {
			const doc = await semearDocumento(null)
			await preAnaliseAberta(CORRESPONDENTE_ID)

			await gravar(
				'atribuir_pre_analise',
				'pre_analise',
				randomUUID(),
				{ preAnalise: { correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID } },
				admin,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.entidade, l.entidadeId])).toEqual([
				[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR', 'documento', doc],
			])
			expect(linhas[0]).toMatchObject({
				titulo: 'Pré-análise para você',
				descricao: 'Thiago Souza mandou os documentos pelo app: analise antes da negociação',
			})
		})

		it('a atribuição do Gerente sem documento aguardando não avisa ninguém', async () => {
			await preAnaliseAberta(CORRESPONDENTE_ID)

			await gravar(
				'atribuir_pre_analise',
				'pre_analise',
				randomUUID(),
				{ preAnalise: { correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID } },
				admin,
			)

			expect(await notificacoes()).toEqual([])
		})

		it('a órfã que segue órfã não avisa de novo', async () => {
			const doc = await semearDocumento(null)
			await preAnaliseAberta(null)

			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{
					tipo: 'COMPROVANTE_RESIDENCIA',
					situacao: 'AGUARDANDO_REVISAO',
					retomada: false,
					preAnalise: SEM_PRE_ANALISE,
				},
				comoCliente,
				true,
			)

			expect(await notificacoes()).toEqual([])
		})

		it('o reenvio que reabre com o mesmo correspondente avisa uma vez, pelo documento reenviado', async () => {
			const doc = await semearDocumento(null)
			await preAnaliseAberta(CORRESPONDENTE_ID)

			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{
					tipo: 'COMPROVANTE_RESIDENCIA',
					situacao: 'AGUARDANDO_REVISAO',
					retomada: false,
					preAnalise: { correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID },
				},
				comoCliente,
				true,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR'],
			])
			expect(linhas[0]?.descricao).toBe('Comprovante de residência de Thiago Souza, enviado pelo cliente')
		})

		it('o reenvio sem troca avisa o correspondente da pré-análise aberta', async () => {
			const doc = await semearDocumento(null)
			await preAnaliseAberta(CORRESPONDENTE_ID)

			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{
					tipo: 'COMPROVANTE_RESIDENCIA',
					situacao: 'AGUARDANDO_REVISAO',
					retomada: false,
					preAnalise: { correspondenteAntes: CORRESPONDENTE_ID, correspondenteDepois: CORRESPONDENTE_ID },
				},
				comoCliente,
				true,
			)

			expect((await notificacoes()).map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR'],
			])
		})

		it('a liberação da recusada que reabre escolhendo avisa o escolhido', async () => {
			const doc = await semearDocumento(null)
			await preAnaliseAberta(CORRESPONDENTE_ID)

			await gravar(
				'liberar_pre_aprovacao_recusada',
				'jornada',
				JORNADA,
				{
					motivo: 'Conversou',
					preAnalise: { correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID },
				},
				admin,
			)

			expect((await notificacoes()).map(l => [l.destinatarioId, l.entidadeId])).toEqual([
				[CORRESPONDENTE_ID, doc],
			])
		})

		it('a saída do correspondente avisa os Gerentes das pré-análises órfãs, num aviso só', async () => {
			const outro = await semearCliente(randomUUID(), '15350946056')
			await db.update(cliente).set({ nome: 'Ana Lima' }).where(eq(cliente.id, outro))

			await gravar(
				'desativar_usuario',
				'usuario',
				CORRESPONDENTE_ID,
				{ ativo: false, preAnalisesOrfas: [CLIENTE_ID] },
				admin,
			)
			let linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.entidade, l.entidadeId])).toEqual([
				[ADMIN_ID, 'SOLICITACAO_ADMINISTRATIVA', 'cliente', CLIENTE_ID],
			])
			expect(linhas[0]?.descricao).toBe(
				'Pré-análise de Thiago Souza sem correspondente: atribua na ficha do cliente.',
			)

			await truncar(['notificacao'])
			await gravar(
				'editar_permissoes',
				'usuario',
				CORRESPONDENTE_ID,
				{ de: 'CORRESPONDENTE', para: 'CORRETOR', preAnalisesOrfas: [CLIENTE_ID, outro] },
				admin,
			)
			linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.entidade, l.entidadeId])).toEqual([
				[ADMIN_ID, 'SOLICITACAO_ADMINISTRATIVA', 'cliente', CLIENTE_ID],
			])
			expect(linhas[0]?.descricao).toBe(
				'2 pré-análises sem correspondente (Thiago Souza, Ana Lima): atribua na ficha de cada cliente.',
			)
		})

		describe('o Gerente que deixa a órfã é avisado dela (é ele quem atribui)', () => {
			const outroGerente = async () => (await criarCorrespondente({ papel: 'GERENTE' })).id

			it('um Gerente só: a desativação com 2 órfãs avisa ele, num aviso, com alvo no primeiro cliente', async () => {
				const outro = await semearCliente(randomUUID(), '15350946056')
				await gravar(
					'desativar_usuario',
					'usuario',
					CORRESPONDENTE_ID,
					{ ativo: false, preAnalisesOrfas: [CLIENTE_ID, outro] },
					admin,
				)
				expect((await notificacoes()).map(l => [l.destinatarioId, l.entidade, l.entidadeId])).toEqual([
					[ADMIN_ID, 'cliente', CLIENTE_ID],
				])
			})

			it('dois Gerentes: os dois recebem, um aviso cada', async () => {
				const segundo = await outroGerente()
				await gravar(
					'editar_permissoes',
					'usuario',
					CORRESPONDENTE_ID,
					{ de: 'CORRESPONDENTE', para: 'CORRETOR', preAnalisesOrfas: [CLIENTE_ID] },
					admin,
				)
				expect((await notificacoes()).map(l => l.destinatarioId).sort()).toEqual([ADMIN_ID, segundo].sort())
			})

			it('a liberação da recusada que deixa órfã avisa o Gerente que liberou', async () => {
				await semearDocumento(null)
				await db
					.insert(preAnalise)
					.values({ id: randomUUID(), clienteId: CLIENTE_ID, correspondenteId: null, abertaEm: new Date() })
				await gravar(
					'liberar_pre_aprovacao_recusada',
					'jornada',
					randomUUID(),
					{
						motivo: 'Conversou',
						preAnalise: { correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: true },
					},
					admin,
				)
				expect((await notificacoes()).map(l => [l.destinatarioId, l.entidade, l.entidadeId])).toEqual([
					[ADMIN_ID, 'cliente', CLIENTE_ID],
				])
			})

			it('o autor segue fora dos outros avisos: a solicitação avisa só o outro Gerente', async () => {
				const segundo = await outroGerente()
				await gravar(
					'abrir_solicitacao',
					'solicitacao',
					randomUUID(),
					{ tipo: 'CANCELAMENTO', estado: 'PENDENTE' },
					admin,
				)
				expect((await notificacoes()).map(l => l.destinatarioId)).toEqual([segundo])
			})
		})

		it('a saída sem pré-análise órfã não avisa ninguém', async () => {
			await gravar(
				'editar_permissoes',
				'usuario',
				CORRESPONDENTE_ID,
				{ de: 'CORRESPONDENTE', para: 'CORRETOR' },
				corretor,
			)
			expect(await notificacoes()).toEqual([])
		})
	})

	/**
	 * Review da task 118 (passo 3): o que ela pede "ao Gerente" no modo corretor também a avisa. Com uma gerente só, a
	 * derivação, que tira quem agiu, não avisava ninguém, e a tela dizia que o Gerente foi avisado.
	 */
	describe('a gerente que age no modo corretor', () => {
		it('é avisada do pedido de acesso, do aviso de desistência e do documento sem correspondente ativo', async () => {
			await gravar(
				'abrir_solicitacao',
				'solicitacao',
				randomUUID(),
				{ tipo: 'CANCELAMENTO', estado: 'PENDENTE' },
				gerenteNoModo,
			)
			await gravar(
				'avisar_desistencia',
				'negociacao',
				NEGOCIACAO_ID,
				{ etapa: 'CONTRATO_ASSINADO', motivo: 'cliente perdeu o emprego' },
				gerenteNoModo,
			)
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar(
				'confirmar_anexo',
				'documento',
				doc,
				{ tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'AGUARDANDO_REVISAO' },
				gerenteNoModo,
			)

			expect((await notificacoes()).map(l => [l.destinatarioId, l.tipo]).sort()).toEqual(
				[
					[ADMIN_ID, 'DESISTENCIA_AVISADA'],
					[ADMIN_ID, 'DOCUMENTO_PARA_REVISAR'],
					[ADMIN_ID, 'SOLICITACAO_ADMINISTRATIVA'],
				].sort(),
			)
		})

		it('o aviso que vai a outro (o correspondente ativo) não a avisa', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar(
				'confirmar_anexo',
				'documento',
				doc,
				{ tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'AGUARDANDO_REVISAO' },
				gerenteNoModo,
			)
			expect((await notificacoes()).map(l => l.destinatarioId)).toEqual([CORRESPONDENTE_ID])
		})
	})

	describe('preferência', () => {
		const dados = { tipo: 'CANCELAMENTO', estado: 'PENDENTE' }

		it('tipo desligado cria a notificação sem e-mail', async () => {
			await db
				.insert(preferenciaNotificacao)
				.values({ usuarioId: ADMIN_ID, tiposSemEmail: ['SOLICITACAO_ADMINISTRATIVA'] })
			const pendentes = await gravar('abrir_solicitacao', 'solicitacao', randomUUID(), dados, corretor)

			const [linha] = await notificacoes()
			expect(linha?.email).toBe('DESLIGADO')
			expect(pendentes).toEqual([])
		})

		it('resumo diário deixa o e-mail esperando o resumo', async () => {
			await db.insert(preferenciaNotificacao).values({ usuarioId: ADMIN_ID, frequencia: 'RESUMO_DIARIO' })
			const pendentes = await gravar('abrir_solicitacao', 'solicitacao', randomUUID(), dados, corretor)

			const [linha] = await notificacoes()
			expect(linha?.email).toBe('AGUARDANDO_RESUMO')
			expect(pendentes).toEqual([])
		})
	})

	it('ação desfeita não deixa notificação', async () => {
		const { error } = await tryCatchAsync(() =>
			db.transaction(async tx => {
				await gravarEventos(
					[
						{
							acao: 'abrir_solicitacao',
							entidade: 'solicitacao',
							entidadeId: randomUUID(),
							clienteId: CLIENTE_ID,
							dados: { tipo: 'CANCELAMENTO', estado: 'PENDENTE' },
						},
					],
					corretor,
					false,
					tx,
				)
				throw new Error('falha depois de auditar')
			}),
		)

		expect(error).toBeInstanceOf(Error)
		expect(await notificacoes()).toEqual([])
	})

	it('ação sem regra não notifica ninguém', async () => {
		await gravar('liberar_continuacao', 'lead', randomUUID(), { motivo: 'quitou' }, corretor)
		expect(await notificacoes()).toEqual([])
	})

	describe('correção de dados a pedido do titular', () => {
		it('avisa o correspondente, com e-mail mesmo com o tipo desligado', async () => {
			await db
				.insert(preferenciaNotificacao)
				.values({ usuarioId: CORRESPONDENTE_ID, tiposSemEmail: ['AVISO_LGPD'], frequencia: 'RESUMO_DIARIO' })
			const dados = { campos: ['email', 'endereco'], avisados: [CORRESPONDENTE_ID] }
			const pendentes = await gravar(
				'corrigir_dados_do_titular',
				'pedido_titular',
				randomUUID(),
				dados,
				admin,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.email])).toEqual([
				[CORRESPONDENTE_ID, 'AVISO_LGPD', 'PENDENTE'],
			])
			expect(linhas[0]?.titulo).toBe('Dados do cliente corrigidos')
			/** Leva ao cliente, que corretor e correspondente abrem — não ao pedido, que é só de quem atende. */
			expect([linhas[0]?.entidade, linhas[0]?.entidadeId]).toEqual(['cliente', CLIENTE_ID])
			expect(linhas[0]?.descricao).toBe(
				'Thiago Souza: e-mail e endereço corrigidos a pedido do titular. Atualize no banco se já foram enviados.',
			)
			expect(pendentes).toEqual([linhas[0]?.id as string])
		})

		it('sem ninguém para avisar, não avisa', async () => {
			const dados = { campos: ['nome'], avisados: [] }
			await gravar('corrigir_dados_do_titular', 'pedido_titular', randomUUID(), dados, admin)
			expect(await notificacoes()).toEqual([])
		})
	})

	describe('quem recebe o aviso da correção', () => {
		const negociacao: { correspondenteId: string | null; corretorId: string } = {
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
		}
		const avisados = (autorId: string, n = negociacao) =>
			db.transaction(tx => avisadosDaCorrecao(n, autorId, tx))
		const inativar = (id: string) => db.update(usuario).set({ ativo: false }).where(eq(usuario.id, id))

		it('o correspondente e o corretor da negociação', async () => {
			expect(await avisados(ADMIN_ID)).toEqual([
				{ id: CORRESPONDENTE_ID, papel: Papel.CORRESPONDENTE },
				{ id: CORRETOR_ID, papel: Papel.CORRETOR },
			])
		})

		it('correspondente inativo: só o corretor', async () => {
			await inativar(CORRESPONDENTE_ID)
			expect(await avisados(ADMIN_ID)).toEqual([{ id: CORRETOR_ID, papel: Papel.CORRETOR }])
		})

		it('negociação sem correspondente: só o corretor', async () => {
			expect(await avisados(ADMIN_ID, { correspondenteId: null, corretorId: CORRETOR_ID })).toEqual([
				{ id: CORRETOR_ID, papel: Papel.CORRETOR },
			])
		})

		it('os dois inativos: os administradores gerais', async () => {
			await inativar(CORRESPONDENTE_ID)
			await inativar(CORRETOR_ID)
			expect(await avisados(randomUUID())).toEqual([{ id: ADMIN_ID, papel: Papel.GERENTE }])
		})

		/** Task 59: a linha do Gerente ainda `DONO` (antes da 0048) é avisada, com o papel de hoje. */
		it('os dois inativos e o Gerente ainda DONO: ele, como GERENTE', async () => {
			await inativar(CORRESPONDENTE_ID)
			await inativar(CORRETOR_ID)
			await db.update(usuario).set({ papel: 'DONO' }).where(eq(usuario.id, ADMIN_ID))
			expect(await avisados(randomUUID())).toEqual([{ id: ADMIN_ID, papel: Papel.GERENTE }])
		})

		it('quem corrigiu não é avisado da própria ação, nem como administrador', async () => {
			await inativar(CORRESPONDENTE_ID)
			await inativar(CORRETOR_ID)
			expect(await avisados(ADMIN_ID)).toEqual([])
		})
	})
})
