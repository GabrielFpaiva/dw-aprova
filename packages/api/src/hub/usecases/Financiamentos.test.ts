import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarDocumento,
	criarEmpreendimento,
	criarEvento,
	criarNegociacao,
	criarProcesso,
	criarRetorno,
	criarSimulacao,
	criarSolicitacao,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { DetalheDoProcesso } from './DetalheDoProcesso'
import { FilaDeProcessos } from './FilaDeProcessos'

/** Hub sem admin: o Dono vê, não opera (decisão 11). */
const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }
const AGORA = new Date('2026-09-21T15:00:00-03:00')
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

describe('hub · A07/A08 financiamentos Caixa', () => {
	let bed: TestBed
	const listar = (input: object = {}, ctx: typeof dono = dono) =>
		bed.resolve<FilaDeProcessos>(FilaDeProcessos).execute(input, ctx)
	const detalhar = (id: string) => bed.resolve<DetalheDoProcesso>(DetalheDoProcesso).execute({ id }, dono)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	async function processo(
		nome: string,
		etapa: 'DOCUMENTOS_RECEBIDOS' | 'SIMULACAO' | 'EM_ANALISE' | 'PENDENCIA' | 'RECUSADO',
		parado: number,
		extra: Record<string, unknown> = {},
		correspondenteId: string = CORRESPONDENTE_ID,
	) {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const c = await criarCliente({ nome })
		const u = await criarUnidade(emp.id, {
			bloco: 'T2',
			numero: String(700 + Math.floor(Math.random() * 99)),
		})
		const n = await criarNegociacao({
			clienteId: c.id,
			unidadeId: u.id,
			corretorId: CORRETOR_ID,
			correspondenteId,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})
		const p = await criarProcesso({
			negociacaoId: n.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa,
			atualizadoEm: diasAtras(parado, AGORA),
			...extra,
		})
		return { c, u, n, p }
	}

	it('a fila é todo processo aberto, parado há mais tempo primeiro, com a contagem por etapa', async () => {
		await processo('Ana Paula Santos', 'EM_ANALISE', 11, { protocolo: '2026-0841' })
		await processo('Jéssica Oliveira', 'PENDENCIA', 2, { protocolo: '2026-0798' })
		await processo('Rafael Menezes', 'DOCUMENTOS_RECEBIDOS', 0.25)
		await processo('Encerrado', 'RECUSADO', 30, { encerradoEm: diasAtras(29, AGORA) })

		const tela = await listar()

		expect(tela.processos.map(p => p.cliente)).toEqual([
			'Ana Paula Santos',
			'Jéssica Oliveira',
			'Rafael Menezes',
		])
		expect(tela.processos[0]).toMatchObject({
			unidade: expect.stringMatching(/^Reserva do Vale · T2 · /),
			correspondente: 'Correspondente de Teste',
			protocolo: '2026-0841',
			etapa: 'EM_ANALISE',
		})
		expect(tela.processos[0]?.paradoDesdeEm).toEqual(diasAtras(11, AGORA))
		expect(tela.contagem).toMatchObject({ TODOS: 3, DOCUMENTOS: 1, EM_ANALISE: 1, PENDENCIA: 1, APROVADO: 0 })
	})

	it('processo de negociação com troca pendente aparece como aguardando troca, e filtra por etapa', async () => {
		const { n } = await processo('Carlos Henrique Lima', 'SIMULACAO', 1)
		await criarSolicitacao({ negociacaoId: n.id, solicitanteId: CORRETOR_ID, tipo: 'TROCA_DE_UNIDADE' })
		await processo('Juliana Prado', 'SIMULACAO', 2)

		const tela = await listar({ etapa: 'SIMULACAO' })

		expect(Object.fromEntries(tela.processos.map(p => [p.cliente, p.etapa]))).toEqual({
			'Carlos Henrique Lima': 'AGUARDANDO_TROCA',
			'Juliana Prado': 'SIMULACAO',
		})
	})

	it('indicadores: abertos e média de dias em análise; em pendência e retornos sem resolução; aprovados e contratos emitidos no mês', async () => {
		await processo('A', 'EM_ANALISE', 10)
		await processo('B', 'EM_ANALISE', 20)
		const { p } = await processo('C', 'PENDENCIA', 2)
		await criarRetorno({ processoId: p.id, registradoPor: CORRESPONDENTE_ID })
		await criarRetorno({
			processoId: p.id,
			registradoPor: CORRESPONDENTE_ID,
			resolvidoEm: diasAtras(1, AGORA),
			resolvidoPor: CORRESPONDENTE_ID,
		})
		await criarEvento({
			acao: 'avancar_etapa_bancaria',
			entidade: 'processo_caixa',
			dados: { etapa: 'APROVADO' },
			em: diasAtras(3, AGORA),
		})
		await criarEvento({
			acao: 'avancar_etapa_bancaria',
			entidade: 'processo_caixa',
			dados: { etapa: 'CONTRATO_EMITIDO' },
			em: diasAtras(2, AGORA),
		})
		await criarEvento({
			acao: 'avancar_etapa_bancaria',
			entidade: 'processo_caixa',
			dados: { etapa: 'APROVADO' },
			em: diasAtras(40, AGORA),
		})

		const { indicadores } = await listar()

		expect(indicadores).toEqual({
			abertos: 3,
			diasMediosEmAnalise: 15,
			emPendencia: 1,
			retornosSemResolucao: 1,
			aprovadosNoMes: 1,
			contratosNoMes: 1,
		})
	})

	it('o detalhe: etapas com data pela trilha, a simulação mais recente e os documentos do cliente', async () => {
		const { c, p } = await processo('Ana Paula Santos', 'EM_ANALISE', 11, {
			protocolo: '2026-0841',
			enviadoEm: diasAtras(11, AGORA),
		})
		const evento = (etapa: string, dias: number) =>
			criarEvento({
				acao: 'avancar_etapa_bancaria',
				entidade: 'processo_caixa',
				entidadeId: p.id,
				dados: { etapa },
				em: diasAtras(dias, AGORA),
			})
		await evento('SIMULACAO', 13)
		await evento('DOCUMENTACAO_ENVIADA', 11)
		await evento('EM_ANALISE', 11)
		await criarSimulacao({
			processoId: p.id,
			registradaPor: CORRESPONDENTE_ID,
			parcelaEstimada: '1500.00',
			registradaEm: diasAtras(14, AGORA),
		})
		await criarSimulacao({
			processoId: p.id,
			registradaPor: CORRESPONDENTE_ID,
			parcelaEstimada: '1847.00',
			registradaEm: diasAtras(13, AGORA),
		})
		await criarDocumento({ clienteId: c.id, tipo: 'RG_CPF', situacao: 'APROVADO' })
		await criarDocumento({ clienteId: c.id, tipo: 'CERTIDAO_ESTADO_CIVIL', situacao: 'DEVOLVIDO' })

		const tela = await detalhar(p.id)

		expect(tela.processo).toMatchObject({
			protocolo: '2026-0841',
			cliente: 'Ana Paula Santos',
			correspondente: 'Correspondente de Teste',
			etapa: 'EM_ANALISE',
		})
		expect(tela.etapas.map(e => [e.etapa, e.estado])).toEqual([
			['DOCUMENTOS_RECEBIDOS', 'feito'],
			['SIMULACAO', 'feito'],
			['DOCUMENTACAO_ENVIADA', 'feito'],
			['EM_ANALISE', 'atual'],
			['PENDENCIA', 'futuro'],
			['APROVADO', 'futuro'],
			['CONTRATO_EMITIDO', 'futuro'],
			['CONTRATO_ASSINADO', 'futuro'],
		])
		expect(tela.etapas[1]?.em).toEqual(diasAtras(13, AGORA))
		expect(tela.simulacao).toMatchObject({
			parcelaEstimada: '1847.00',
			prazoMeses: 360,
			registradaPor: 'Correspondente de Teste',
		})
		// Na ordem do enum, que é a do pen: RG e CPF primeiro.
		expect(tela.documentos).toEqual([
			{ tipo: 'RG_CPF', situacao: 'APROVADO' },
			{ tipo: 'CERTIDAO_ESTADO_CIVIL', situacao: 'DEVOLVIDO' },
		])
	})

	it('o detalhe: no empate de instante, a simulação vigente é a de maior id (decisão 12)', async () => {
		const { p } = await processo('Ana Paula Santos', 'SIMULACAO', 1)
		const em = diasAtras(2, AGORA)
		// O de maior id primeiro: sem desempate, a varredura do índice devolveria o último inserido.
		await criarSimulacao({
			id: 'ffffffff-ffff-4fff-bfff-ffffffffffff',
			processoId: p.id,
			registradaPor: CORRESPONDENTE_ID,
			registradaEm: em,
			parcelaEstimada: '2000.00',
		})
		await criarSimulacao({
			id: '00000000-0000-4000-8000-000000000001',
			processoId: p.id,
			registradaPor: CORRESPONDENTE_ID,
			registradaEm: em,
			parcelaEstimada: '1000.00',
		})
		expect((await detalhar(p.id)).simulacao?.parcelaEstimada).toBe('2000.00')
	})

	it('para o correspondente, a fila e os indicadores são só dos processos dele; o Dono vê todos', async () => {
		const outro = await criarCorrespondente({ nome: 'Fernanda Melo' })
		const { p: meu } = await processo('Meu', 'PENDENCIA', 3)
		await processo('Meu em análise', 'EM_ANALISE', 10)
		const { p: dela } = await processo('Dela', 'PENDENCIA', 5, {}, outro.id)
		await processo('Dela em análise', 'EM_ANALISE', 30, {}, outro.id)
		await criarRetorno({ processoId: meu.id, registradoPor: CORRESPONDENTE_ID })
		await criarRetorno({ processoId: dela.id, registradoPor: outro.id })
		await criarRetorno({ processoId: dela.id, registradoPor: outro.id })
		const aprovado = (entidadeId: string) =>
			criarEvento({
				acao: 'avancar_etapa_bancaria',
				entidade: 'processo_caixa',
				entidadeId,
				dados: { etapa: 'APROVADO' },
				em: diasAtras(2, AGORA),
			})
		await aprovado(meu.id)
		await aprovado(dela.id)

		const dele = await listar({}, correspondente)
		const todos = await listar()

		expect(dele.processos.map(p => p.cliente)).toEqual(['Meu em análise', 'Meu'])
		expect(dele.contagem).toMatchObject({ TODOS: 2, PENDENCIA: 1, EM_ANALISE: 1 })
		expect(dele.indicadores).toEqual({
			abertos: 2,
			diasMediosEmAnalise: 10,
			emPendencia: 1,
			retornosSemResolucao: 1,
			aprovadosNoMes: 1,
			contratosNoMes: 0,
		})
		expect(todos.indicadores).toMatchObject({ abertos: 4, retornosSemResolucao: 3, aprovadosNoMes: 2 })
	}, 60_000)

	it('processo que não existe é 404 com nome', async () => {
		expect(await erroDe(detalhar(randomUUID()))).toMatchObject({ code: 'PROCESSO_NAO_ENCONTRADO' })
	})
})
