import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { cliente } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarEmpreendimento,
	criarEvento,
	criarNegociacao,
	criarProcesso,
	criarRetorno,
	criarSolicitacao,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { FilaDeProcessos } from './FilaDeProcessos'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const AGORA = new Date('2026-09-21T15:00:00-03:00')
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

describe('hub · A07 financiamentos Caixa, a fila do correspondente', () => {
	let bed: TestBed
	const listar = (input: object = {}, ctx: typeof gerente = correspondente) =>
		bed.resolve<FilaDeProcessos>(FilaDeProcessos).execute(input, ctx)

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
		etapa: 'DOCUMENTOS_RECEBIDOS' | 'SIMULACAO' | 'EM_ANALISE' | 'INCONFORME' | 'CANCELADO',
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
		await processo('Jéssica Oliveira', 'INCONFORME', 2, { protocolo: '2026-0798' })
		await processo('Rafael Menezes', 'DOCUMENTOS_RECEBIDOS', 0.25)
		await processo('Encerrado', 'CANCELADO', 30, { encerradoEm: diasAtras(29, AGORA) })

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
		expect(tela.contagem).toMatchObject({ TODOS: 3, DOCUMENTOS: 1, EM_ANALISE: 1, INCONFORME: 1 })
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
		const { p: a } = await processo('A', 'EM_ANALISE', 10)
		const { p: b } = await processo('B', 'EM_ANALISE', 20)
		const { p } = await processo('C', 'INCONFORME', 2)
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
			entidadeId: a.id,
			dados: { etapa: 'CONFORME' },
			em: diasAtras(3, AGORA),
		})
		await criarEvento({
			acao: 'registrar_contrato_assinado',
			entidade: 'processo_caixa',
			entidadeId: b.id,
			dados: { etapa: 'CONFORME' },
			em: diasAtras(2, AGORA),
		})
		await criarEvento({
			acao: 'avancar_etapa_bancaria',
			entidade: 'processo_caixa',
			entidadeId: p.id,
			dados: { etapa: 'CONFORME' },
			em: diasAtras(40, AGORA),
		})

		const { indicadores } = await listar()

		expect(indicadores).toEqual({
			abertos: 3,
			diasMediosEmAnalise: 15,
			emPendencia: 1,
			pendenciasAbertas: 1,
			// a (em conformidade) e b (que já teve o contrato registrado depois da conformidade).
			conformesNoMes: 2,
			contratosNoMes: 1,
		})
	})

	it('a fila e os indicadores são só dos processos do correspondente', async () => {
		const outro = await criarCorrespondente({ nome: 'Fernanda Melo' })
		const { p: meu } = await processo('Meu', 'INCONFORME', 3)
		await processo('Meu em análise', 'EM_ANALISE', 10)
		const { p: dela } = await processo('Dela', 'INCONFORME', 5, {}, outro.id)
		await processo('Dela em análise', 'EM_ANALISE', 30, {}, outro.id)
		await criarRetorno({ processoId: meu.id, registradoPor: CORRESPONDENTE_ID })
		await criarRetorno({ processoId: dela.id, registradoPor: outro.id })
		await criarRetorno({ processoId: dela.id, registradoPor: outro.id })
		const aprovado = (entidadeId: string) =>
			criarEvento({
				acao: 'avancar_etapa_bancaria',
				entidade: 'processo_caixa',
				entidadeId,
				dados: { etapa: 'CONFORME' },
				em: diasAtras(2, AGORA),
			})
		await aprovado(meu.id)
		await aprovado(dela.id)

		const dele = await listar()

		expect(dele.processos.map(p => p.cliente)).toEqual(['Meu em análise', 'Meu'])
		expect(dele.contagem).toMatchObject({ TODOS: 2, INCONFORME: 1, EM_ANALISE: 1 })
		expect(dele.indicadores).toEqual({
			abertos: 2,
			diasMediosEmAnalise: 10,
			emPendencia: 1,
			pendenciasAbertas: 1,
			conformesNoMes: 1,
			contratosNoMes: 0,
		})
	}, 60_000)

	/** Alterações de 01/10: o Gerente abre a A07 e vê os processos de todos os correspondentes, só leitura. */
	it('o Gerente vê a fila da imobiliária inteira, com os indicadores de todos', async () => {
		const outro = await criarCorrespondente({ nome: 'Fernanda Melo' })
		await processo('Meu', 'INCONFORME', 3)
		await processo('Dela', 'EM_ANALISE', 30, {}, outro.id)

		const daImobiliaria = await listar({}, gerente)

		expect(daImobiliaria.processos.map(p => [p.cliente, p.correspondente])).toEqual([
			['Dela', 'Fernanda Melo'],
			['Meu', expect.any(String)],
		])
		expect(daImobiliaria.contagem).toMatchObject({ TODOS: 2, INCONFORME: 1, EM_ANALISE: 1 })
		expect(daImobiliaria.indicadores).toMatchObject({ abertos: 2, emPendencia: 1 })
	}, 60_000)

	/** Task 92 (reunião de 08/10): o WhatsApp do cliente à vista na fila, para o contato rápido. */
	it('a linha traz o WhatsApp do cliente, ou nulo', async () => {
		const { c } = await processo('Ana Paula Santos', 'EM_ANALISE', 3)
		await db.update(cliente).set({ telefone: '83999124477' }).where(eq(cliente.id, c.id))
		await processo('Sem Telefone', 'EM_ANALISE', 1)

		const tela = await listar()

		expect(tela.processos.map(p => [p.cliente, p.clienteWhatsapp])).toEqual([
			['Ana Paula Santos', '83999124477'],
			['Sem Telefone', null],
		])
	})

	it('o corretor não abre a fila', async () => {
		const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
		expect(await erroDe(listar({}, corretor))).toMatchObject({ code: 'NAO_AUTORIZADO' })
	})

	/** Task 20: a busca "Buscar cliente ou protocolo" da A07 volta, no servidor. */
	it('a busca acha pelo nome do cliente ou pelo protocolo, e não mexe na contagem', async () => {
		await processo('Thiago Souza', 'EM_ANALISE', 3, { protocolo: '2026-0841' })
		await processo('Ana Lima', 'EM_ANALISE', 2, { protocolo: '2026-0850' })
		await processo('Bruno Reis', 'SIMULACAO', 1)

		const thiago = await listar({ busca: 'THIAGO' })
		expect(thiago.processos.map(p => p.cliente)).toEqual(['Thiago Souza'])
		expect(thiago.contagem.TODOS).toBe(3)
		expect((await listar({ busca: '0850' })).processos.map(p => p.cliente)).toEqual(['Ana Lima'])
		expect((await listar({ busca: 'r', etapa: 'SIMULACAO' })).processos.map(p => p.cliente)).toEqual([
			'Bruno Reis',
		])
		expect((await listar({ busca: '_' })).processos).toHaveLength(0)
		expect(await erroDe(listar({ busca: 'x'.repeat(101) }))).toBeInstanceOf(ZodError)
	})
})
