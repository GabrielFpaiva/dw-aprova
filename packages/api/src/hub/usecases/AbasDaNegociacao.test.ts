import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { cliente, financeiro } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarDocumento,
	criarEmpreendimento,
	criarEvento,
	criarInteresse,
	criarNegociacao,
	criarProcesso,
	criarSimulacao,
	criarSolicitacao,
	criarUnidade,
	criarVisita,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { HistoricoDaNegociacao } from './HistoricoDaNegociacao'
import { HistoricoDoCliente } from './HistoricoDoCliente'
import { NegociacaoDoCorretor } from './NegociacaoDoCorretor'
import { TrilhaDeAuditoria } from './TrilhaDeAuditoria'
import { VisitasDaNegociacao } from './VisitasDaNegociacao'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'corresp@dw.com', papel: Papel.CORRESPONDENTE },
}
const em = (dia: string, hora = '10:00') => new Date(`2026-08-${dia}T${hora}:00-03:00`)

type Quem = typeof gerente | typeof corretor | typeof correspondente

describe('hub · B08 abas da negociação: visitas e histórico, recortados na negociação', () => {
	let bed: TestBed
	const visitas = (id: string, quem: Quem = corretor) =>
		bed.resolve<VisitasDaNegociacao>(VisitasDaNegociacao).execute({ id }, quem)
	const historico = (id: string, quem: Quem = corretor) =>
		bed.resolve<HistoricoDaNegociacao>(HistoricoDaNegociacao).execute({ id }, quem)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	/**
	 * A Ana negocia a T2 · 704, que veio de um interesse com visita; tem também um interesse na
	 * T3 · 102, com visita própria, que não é desta negociação.
	 */
	async function semearAna() {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const t2 = await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })
		const t3 = await criarUnidade(emp.id, { bloco: 'T3', numero: '102' })
		const ana = await criarCliente({ nome: 'Ana Paula Santos', corretorId: CORRETOR_ID })
		const doT2 = await criarInteresse({ clienteId: ana.id, unidadeId: t2.id, estado: 'CONVERTIDO' })
		const doT3 = await criarInteresse({ clienteId: ana.id, unidadeId: t3.id, estado: 'RECEBIDO' })
		const visitaDoT2 = await criarVisita({
			interesseId: doT2.id,
			clienteId: ana.id,
			unidadeId: t2.id,
			corretorId: CORRETOR_ID,
			inicioEm: em('16', '15:00'),
			estado: 'REALIZADA',
		})
		const visitaDoT3 = await criarVisita({
			interesseId: doT3.id,
			clienteId: ana.id,
			unidadeId: t3.id,
			corretorId: CORRETOR_ID,
			inicioEm: em('25', '09:00'),
		})
		const n = await criarNegociacao({
			clienteId: ana.id,
			unidadeId: t2.id,
			corretorId: CORRETOR_ID,
			interesseId: doT2.id,
			createdAt: em('18'),
		})
		return { ana, t2, t3, doT2, doT3, visitaDoT2, visitaDoT3, n }
	}

	describe('visitas', () => {
		it('só as visitas do interesse que virou esta negociação', async () => {
			const { n, visitaDoT2 } = await semearAna()

			const tela = await visitas(n.id)

			expect(tela.visitas.map(v => v.id)).toEqual([visitaDoT2.id])
			expect(tela.visitas[0]).toMatchObject({
				unidade: 'Reserva do Vale · T2 · 704',
				estado: 'REALIZADA',
				inicioEm: em('16', '15:00'),
			})
		})
	})

	describe('histórico', () => {
		it('os eventos da negociação e do que nasceu dela, não os do resto do cliente', async () => {
			const { ana, doT2, doT3, visitaDoT2, visitaDoT3, n } = await semearAna()
			const processo = await criarProcesso({ negociacaoId: n.id, abertoPor: CORRESPONDENTE_ID })
			const simulacao = await criarSimulacao({ processoId: processo.id, registradaPor: CORRESPONDENTE_ID })
			const pedido = await criarSolicitacao({
				negociacaoId: n.id,
				solicitanteId: CORRETOR_ID,
				tipo: 'CANCELAMENTO',
			})
			const doc = await criarDocumento({
				clienteId: ana.id,
				negociacaoId: n.id,
				tipo: 'RG_CPF',
				situacao: 'APROVADO',
			})
			const evento = (acao: string, entidade: string, entidadeId: string, dia: string) =>
				criarEvento({ acao, entidade, entidadeId, clienteId: ana.id, em: em(dia) })
			await evento('registrar_interesse', 'interesse', doT2.id, '10')
			await evento('agendar_visita', 'visita', visitaDoT2.id, '11')
			await evento('iniciar_negociacao', 'negociacao', n.id, '18')
			await evento('confirmar_anexo', 'documento', doc.id, '19')
			await evento('abrir_processo_caixa', 'processo_caixa', processo.id, '20')
			await evento('registrar_simulacao', 'simulacao', simulacao.id, '21')
			await evento('abrir_solicitacao', 'solicitacao', pedido.id, '22')
			// fora: o outro interesse, a visita dele e o cadastro do cliente
			await evento('registrar_interesse', 'interesse', doT3.id, '23')
			await evento('agendar_visita', 'visita', visitaDoT3.id, '24')
			await evento('cadastrar_cliente', 'cliente', ana.id, '09')

			const tela = await historico(n.id)

			expect(tela.total).toBe(7)
			expect(tela.eventos.map(e => e.acao)).toEqual([
				'abrir_solicitacao',
				'registrar_simulacao',
				'abrir_processo_caixa',
				'confirmar_anexo',
				'iniciar_negociacao',
				'agendar_visita',
				'registrar_interesse',
			])
		})

		/**
		 * Review da #188 (Codex): o evento do contrato guarda a comissão (task 70), que só o Gerente vê. O
		 * histórico do corretor (B08 e B16) sai sem ela; o do Gerente e a A12, com ela.
		 */
		it('a comissão do contrato não chega ao corretor; o Gerente e a A12 a leem', async () => {
			const { ana, n } = await semearAna()
			await criarEvento({
				acao: 'avancar_etapa',
				entidade: 'negociacao',
				entidadeId: n.id,
				clienteId: ana.id,
				dados: {
					de: 'FINANCIAMENTO_EM_ANDAMENTO',
					para: 'CONTRATO_ASSINADO',
					vgv: '180000.00',
					comissaoPercentual: '5.00',
					comissao: '9000.00',
				},
				em: em('26'),
			})
			const doContrato = (eventos: { acao: string; dados: Record<string, unknown> }[]) =>
				eventos.find(e => e.acao === 'avancar_etapa')?.dados

			const semComissao = { de: 'FINANCIAMENTO_EM_ANDAMENTO', para: 'CONTRATO_ASSINADO', vgv: '180000.00' }
			expect(doContrato((await historico(n.id, corretor)).eventos)).toEqual(semComissao)
			const doCliente = await bed
				.resolve<HistoricoDoCliente>(HistoricoDoCliente)
				.execute({ id: ana.id }, corretor)
			expect(doContrato(doCliente.eventos)).toEqual(semComissao)

			const comComissao = { ...semComissao, comissaoPercentual: '5.00', comissao: '9000.00' }
			expect(doContrato((await historico(n.id, gerente)).eventos)).toEqual(comComissao)
			const trilha = await bed
				.resolve<TrilhaDeAuditoria>(TrilhaDeAuditoria)
				.execute({ de: em('25'), ate: em('27') }, gerente)
			expect(doContrato(trilha.eventos)).toEqual(comComissao)
		})

		/** Review da #184: o financeiro nasce da negociação (task 68), e os eventos dele são dela. */
		it('os eventos do financeiro da negociação entram', async () => {
			const { ana, n } = await semearAna()
			const processo = await criarProcesso({ negociacaoId: n.id, abertoPor: CORRESPONDENTE_ID })
			const financeiroId = randomUUID()
			await db.insert(financeiro).values({
				id: financeiroId,
				negociacaoId: n.id,
				processoId: processo.id,
				etapa: 'AGUARDANDO_PREFEITURA',
			})
			await criarEvento({
				acao: 'registrar_pagamento_da_prefeitura',
				entidade: 'financeiro',
				entidadeId: financeiroId,
				clienteId: ana.id,
				em: em('26'),
			})

			const tela = await historico(n.id)

			expect(tela.eventos.map(e => [e.acao, e.entidade])).toEqual([
				['registrar_pagamento_da_prefeitura', 'financeiro'],
			])
		})
	})

	describe('contagem das abas (B08)', () => {
		it('cada número bate com a lista da aba: documentos do cliente como a aba os lista e visitas da negociação', async () => {
			const { ana, n } = await semearAna()
			// renda informal também: a primeira leva tem a vaga do extrato bancário (task 105)
			await db.update(cliente).set({ rendaTipo: 'FORMAL_E_INFORMAL' }).where(eq(cliente.id, ana.id))
			await criarDocumento({ clienteId: ana.id, negociacaoId: n.id, tipo: 'RG_CPF', situacao: 'APROVADO' })
			// a aba Documentos da B08 é a do cliente: o documento de antes da negociação conta
			await criarDocumento({ clienteId: ana.id, tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'APROVADO' })
			// a devolução ainda sem reenvio aparece na aba (a B09 a põe na vaga, como "Corrigir")
			await criarDocumento({
				clienteId: ana.id,
				negociacaoId: n.id,
				tipo: 'EXTRATO_BANCARIO',
				situacao: 'DEVOLVIDO',
			})
			// o upload abandonado, não
			await criarDocumento({ clienteId: ana.id, tipo: 'CERTIDAO_NASCIMENTO', situacao: 'ABANDONADO' })
			// a visita ao outro interesse (T3) é do cliente, não desta negociação

			const lida = await bed
				.resolve<NegociacaoDoCorretor>(NegociacaoDoCorretor)
				.execute({ id: n.id }, corretor)

			expect(lida.contagem).toEqual({ documentos: 3, visitas: (await visitas(n.id)).visitas.length })
			expect(lida.contagem).toEqual({ documentos: 3, visitas: 1 })

			// sem renda declarada não há vaga de extrato, mas a devolução segue na aba como "Corrigir": a fila do
			// dia leva a ela (task 105, a regra da review da #174 para todo tipo sem vaga que o anexo aceita)
			await db.update(cliente).set({ rendaTipo: null }).where(eq(cliente.id, ana.id))
			expect(
				(await bed.resolve<NegociacaoDoCorretor>(NegociacaoDoCorretor).execute({ id: n.id }, corretor))
					.contagem.documentos,
			).toBe(3)
		})
	})

	describe('quem lê', () => {
		it('o Gerente lê qualquer negociação', async () => {
			const { n } = await semearAna()
			expect((await visitas(n.id, gerente)).visitas).toHaveLength(1)
			expect((await historico(n.id, gerente)).total).toBe(0)
		})

		it('negociação de outro corretor responde como se não existisse', async () => {
			const { n } = await semearAna()
			for (const ler of [visitas, historico])
				expect(await erroDe(ler(n.id, outroCorretor))).toMatchObject({ code: 'NEGOCIACAO_NAO_ENCONTRADA' })
		})

		it('negociação que não existe é 404 com nome', async () => {
			for (const ler of [visitas, historico])
				expect(await erroDe(ler(randomUUID()))).toMatchObject({ code: 'NEGOCIACAO_NAO_ENCONTRADA' })
		})

		it('o correspondente não lê estas abas', async () => {
			const { n } = await semearAna()
			for (const ler of [visitas, historico])
				expect(await erroDe(ler(n.id, correspondente))).toMatchObject({ code: 'NAO_AUTORIZADO' })
		})
	})
})
