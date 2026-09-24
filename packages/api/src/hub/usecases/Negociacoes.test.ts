import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarNegociacao,
	criarProcesso,
	criarSolicitacao,
	criarUnidade,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { DetalheDaNegociacao } from './DetalheDaNegociacao'
import { ListaDeNegociacoes } from './ListaDeNegociacoes'

/** Hub sem admin: o Dono vê, não opera (decisão 11). */
const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }

describe('hub · A05/A06 negociações', () => {
	let bed: TestBed
	const listar = (input: object = {}) =>
		bed.resolve<ListaDeNegociacoes>(ListaDeNegociacoes).execute(input, dono)
	const detalhar = (id: string) => bed.resolve<DetalheDaNegociacao>(DetalheDaNegociacao).execute({ id }, dono)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	async function semear() {
		const emp = await criarEmpreendimento({ nome: 'Vista Norte' })
		const neg = async (nome: string, numero: string, extra: Record<string, unknown> = {}) => {
			const c = await criarCliente({ nome })
			const u = await criarUnidade(emp.id, {
				bloco: 'T1',
				numero,
				valor: '289000.00',
				estado: 'EM_NEGOCIACAO',
			})
			return {
				n: await criarNegociacao({ clienteId: c.id, unidadeId: u.id, corretorId: CORRETOR_ID, ...extra }),
				u,
			}
		}
		const troca = await neg('Carlos Henrique Lima', '302')
		const nova = await criarUnidade(emp.id, { bloco: 'T1', numero: '610' })
		await criarSolicitacao({
			negociacaoId: troca.n.id,
			solicitanteId: CORRETOR_ID,
			tipo: 'TROCA_DE_UNIDADE',
			unidadeNovaId: nova.id,
			motivo: 'cliente quer andar mais alto',
		})
		const pend = await neg('Jéssica Oliveira', '1201', {
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			correspondenteId: CORRESPONDENTE_ID,
		})
		await criarProcesso({ negociacaoId: pend.n.id, abertoPor: CORRESPONDENTE_ID, etapa: 'PENDENCIA' })
		await neg('Thiago Souza', '411')
		await neg('Bruna Ferraz', '903', { etapa: 'IMOVEL_ENTREGUE' })
		await neg('Marcos Dias', '905', { etapa: 'CANCELADA' })
		return { troca }
	}

	it('as abas: ativas, aguardando decisão (subconjunto das ativas), concluídas e canceladas', async () => {
		await semear()

		const tela = await listar()

		expect(tela.contagem).toEqual({ ATIVAS: 3, AGUARDANDO_DECISAO: 1, CONCLUIDAS: 1, CANCELADAS: 1 })
		expect(tela.negociacoes.map(n => n.cliente).sort()).toEqual([
			'Carlos Henrique Lima',
			'Jéssica Oliveira',
			'Thiago Souza',
		])
	})

	it('a situação da linha: pedido pendente vence o processo, que vence a etapa', async () => {
		await semear()

		const situacao = Object.fromEntries((await listar()).negociacoes.map(n => [n.cliente, n.situacao]))

		expect(situacao).toEqual({
			'Carlos Henrique Lima': 'TROCA_SOLICITADA',
			'Jéssica Oliveira': 'PENDENCIA_CAIXA',
			'Thiago Souza': 'INICIADA',
		})
	})

	it('a linha traz unidade por extenso, corretor e valor da unidade', async () => {
		await semear()

		const { negociacoes } = await listar({ aba: 'AGUARDANDO_DECISAO' })

		expect(negociacoes).toHaveLength(1)
		expect(negociacoes[0]).toMatchObject({
			unidade: 'Vista Norte · T1 · 302',
			corretor: 'Corretor de Teste',
			valor: '289000.00',
		})
	})

	it('o detalhe junta cabeçalho, a jornada do cliente, o pedido pendente e a unidade bloqueada', async () => {
		const { troca } = await semear()

		const tela = await detalhar(troca.n.id)

		expect(tela.negociacao).toMatchObject({
			cliente: 'Carlos Henrique Lima',
			unidade: 'Vista Norte · T1 · 302',
			valor: '289000.00',
			corretor: 'Corretor de Teste',
			situacao: 'TROCA_SOLICITADA',
		})
		expect(tela.jornada.find(p => p.passo === 'NEGOCIACAO_INICIADA')?.estado).toBe('atual')
		expect(tela.solicitacao).toMatchObject({
			tipo: 'TROCA_DE_UNIDADE',
			unidadeAtual: 'Vista Norte · T1 · 302',
			unidadeNova: 'Vista Norte · T1 · 610',
			motivo: 'cliente quer andar mais alto',
			solicitante: 'Corretor de Teste',
		})
		expect(tela.unidade).toMatchObject({ empreendimento: 'Vista Norte', bloco: 'T1', numero: '302' })
	})

	it('negociação sem pedido pendente vem com solicitação nula; inexistente é 404 com nome', async () => {
		await semear()
		const { negociacoes } = await listar()
		const thiago = negociacoes.find(n => n.cliente === 'Thiago Souza')

		expect((await detalhar(thiago?.id as string)).solicitacao).toBeNull()
		expect(await erroDe(detalhar(randomUUID()))).toMatchObject({ code: 'NEGOCIACAO_NAO_ENCONTRADA' })
	})
})
