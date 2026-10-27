import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { DesativarUsuario } from '@equipe/usecases'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { metaDeVenda, negociacao, usuario } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarNegociacao,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { DesempenhoDosCorretores } from './DesempenhoDosCorretores'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const AGORA = new Date('2026-09-23T15:00:00-03:00')

type Etapa = 'CONTRATO_ASSINADO' | 'IMOVEL_ENTREGUE' | 'CANCELADA'

/**
 * Painel de metas e desempenho (task 73, decisão 12): por corretor, a meta do mês, as vendas (negociação
 * com contrato assinado no mês de Fortaleza), o VGV e a comissão somados do que a task 70 gravou.
 */
describe('hub · desempenho dos corretores', () => {
	let bed: TestBed
	let empreendimentoId: string
	const ler = (mes?: string, ctx: object = gerente) =>
		bed.resolve<DesempenhoDosCorretores>(DesempenhoDosCorretores).execute(mes ? { mes } : {}, ctx)

	const venda = async (
		corretorId: string,
		em: string,
		vgv: string,
		comissao: { percentual: string; valor: string } | null = null,
		etapa: Etapa = 'CONTRATO_ASSINADO',
	) => {
		const c = await criarCliente({ corretorId })
		const u = await criarUnidade(empreendimentoId)
		return criarNegociacao({
			clienteId: c.id,
			unidadeId: u.id,
			corretorId,
			etapa,
			contratoAssinadoEm: new Date(em),
			vgv,
			comissaoPercentual: comissao?.percentual ?? null,
			comissao: comissao?.valor ?? null,
			...(etapa === 'CANCELADA' ? { encerradaEm: new Date(em), motivoEncerramento: 'desistiu' } : {}),
			...(etapa === 'IMOVEL_ENTREGUE' ? { encerradaEm: new Date(em) } : {}),
		})
	}
	const meta = (corretorId: string, mes: string, quantidade: number) =>
		db.insert(metaDeVenda).values({ id: randomUUID(), corretorId, mes, quantidade, definidaPor: ADMIN_ID })

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		empreendimentoId = (await criarEmpreendimento()).id
	})
	afterAll(() => bed.destroy())

	it('sem mês, lê o mês corrente de Fortaleza; cada corretor ativo aparece, mesmo sem venda nem meta', async () => {
		const lido = await ler()

		expect(lido.mes).toBe('2026-09')
		expect(lido.corretores).toEqual([
			{
				id: CORRETOR_ID,
				nome: 'Corretor de Teste',
				ativo: true,
				recebeMeta: true,
				meta: null,
				vendas: 0,
				vgv: '0.00',
				comissao: '0.00',
				vendasSemComissao: 0,
			},
			{
				id: OUTRO_CORRETOR,
				nome: 'Outro Corretor',
				ativo: true,
				recebeMeta: true,
				meta: null,
				vendas: 0,
				vgv: '0.00',
				comissao: '0.00',
				vendasSemComissao: 0,
			},
		])
		expect(lido.totais).toEqual({ meta: 0, vendas: 0, vgv: '0.00', comissao: '0.00', vendasSemComissao: 0 })
	})

	it('soma as vendas, o VGV e a comissão gravados no contrato, e traz a meta do mês', async () => {
		await venda(CORRETOR_ID, '2026-09-02T10:00:00-03:00', '180000.00', {
			percentual: '5.00',
			valor: '9000.00',
		})
		await venda(CORRETOR_ID, '2026-09-20T10:00:00-03:00', '155000.50', {
			percentual: '5.50',
			valor: '8525.03',
		})
		await venda(CORRETOR_ID, '2026-09-21T10:00:00-03:00', '200000.00')
		await venda(OUTRO_CORRETOR, '2026-09-10T10:00:00-03:00', '300000.00', {
			percentual: '5.00',
			valor: '15000.00',
		})
		await meta(CORRETOR_ID, '2026-09', 4)
		await meta(CORRETOR_ID, '2026-10', 9)

		const { corretores, totais } = await ler('2026-09')

		expect(corretores.map(c => [c.nome, c.meta, c.vendas, c.vgv, c.comissao, c.vendasSemComissao])).toEqual([
			['Corretor de Teste', 4, 3, '535000.50', '17525.03', 1],
			['Outro Corretor', null, 1, '300000.00', '15000.00', 0],
		])
		expect(totais).toEqual({
			meta: 4,
			vendas: 4,
			vgv: '835000.50',
			comissao: '32525.03',
			vendasSemComissao: 1,
		})
	})

	/** O corte é o mês civil de Fortaleza (-03:00), e não o de UTC. */
	it('a venda das 23h do dia 30 em Fortaleza é de setembro; a da 0h do dia 1º, de outubro', async () => {
		await venda(CORRETOR_ID, '2026-09-30T23:30:00-03:00', '100000.00')
		await venda(CORRETOR_ID, '2026-10-01T00:00:00-03:00', '200000.00')
		await venda(CORRETOR_ID, '2026-08-31T23:59:59-03:00', '400000.00')

		expect((await ler('2026-09')).totais.vgv).toBe('100000.00')
		expect((await ler('2026-10')).totais.vgv).toBe('200000.00')
		expect((await ler('2026-08')).totais.vgv).toBe('400000.00')
	})

	/** A entregue foi vendida e segue contando; a cancelada depois do contrato não é venda (spec da 70). */
	it('a entregue conta; a cancelada depois do contrato, não', async () => {
		await venda(CORRETOR_ID, '2026-09-05T10:00:00-03:00', '100000.00', null, 'IMOVEL_ENTREGUE')
		await venda(CORRETOR_ID, '2026-09-06T10:00:00-03:00', '200000.00', null, 'CANCELADA')

		const [dele] = (await ler('2026-09')).corretores
		expect([dele?.vendas, dele?.vgv]).toEqual([1, '100000.00'])
	})

	it('negociação sem contrato não é venda', async () => {
		const c = await criarCliente({ corretorId: CORRETOR_ID })
		await criarNegociacao({
			clienteId: c.id,
			unidadeId: (await criarUnidade(empreendimentoId)).id,
			corretorId: CORRETOR_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})

		expect((await ler('2026-09')).totais.vendas).toBe(0)
	})

	it('ordena por vendas, depois pelo nome', async () => {
		await venda(OUTRO_CORRETOR, '2026-09-10T10:00:00-03:00', '300000.00')

		expect((await ler('2026-09')).corretores.map(c => c.nome)).toEqual([
			'Outro Corretor',
			'Corretor de Teste',
		])
	})

	/**
	 * Quem saiu some do painel, salvo no mês em que vendeu ou tinha meta: o histórico não perde a
	 * venda. Quem nunca foi corretor não aparece.
	 */
	it('o desativado aparece só no mês em que vendeu ou tinha meta', async () => {
		await venda(OUTRO_CORRETOR, '2026-08-10T10:00:00-03:00', '300000.00')
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, OUTRO_CORRETOR))

		const setembro = await ler('2026-09')
		const agosto = await ler('2026-08')

		expect(setembro.corretores.map(c => c.id)).toEqual([CORRETOR_ID])
		expect(agosto.corretores.map(c => [c.id, c.ativo, c.vendas])).toEqual([
			[OUTRO_CORRETOR, false, 1],
			[CORRETOR_ID, true, 0],
		])
		expect(setembro.corretores.map(c => c.id)).not.toContain(CORRESPONDENTE_ID)
	})

	/**
	 * Decisão do Pablo de 30/09: a venda é de quem vendeu. A negociação em `CONTRATO_ASSINADO` ainda
	 * não encerrou e muda de corretor com a carteira; o vendedor gravado no contrato, não.
	 */
	it('a venda conta para quem vendeu, e não para o corretor que tem a negociação hoje', async () => {
		const n = await venda(CORRETOR_ID, '2026-09-10T10:00:00-03:00', '300000.00', {
			percentual: '5.00',
			valor: '15000.00',
		})
		await db.update(negociacao).set({ corretorId: OUTRO_CORRETOR }).where(eq(negociacao.id, n.id))

		const { corretores } = await ler('2026-09')

		expect(corretores.map(c => [c.id, c.vendas, c.vgv, c.comissao])).toEqual([
			[CORRETOR_ID, 1, '300000.00', '15000.00'],
			[OUTRO_CORRETOR, 0, '0.00', '0.00'],
		])
	})

	/**
	 * O caminho de verdade: o Gerente desativa o corretor e passa a carteira a outro (`DesativarUsuario`
	 * com destino, que chama a transferência). O contrato ainda não entregue vai para o destino, e a
	 * venda continua de quem saiu, no mês em que ele vendeu.
	 */
	it('o corretor que saiu levando a carteira para outro continua com as vendas dele', async () => {
		const n = await venda(OUTRO_CORRETOR, '2026-09-10T10:00:00-03:00', '300000.00')

		await bed
			.resolve<DesativarUsuario>(DesativarUsuario)
			.execute({ id: OUTRO_CORRETOR, ativo: false, destinoId: CORRETOR_ID }, gerente)

		const [linha] = await db
			.select({ corretorId: negociacao.corretorId, vendedorId: negociacao.vendedorId })
			.from(negociacao)
			.where(eq(negociacao.id, n.id))
		expect(linha).toEqual({ corretorId: CORRETOR_ID, vendedorId: OUTRO_CORRETOR })
		const { corretores, totais } = await ler('2026-09')
		expect(corretores.map(c => [c.id, c.ativo, c.vendas, c.vgv])).toEqual([
			[OUTRO_CORRETOR, false, 1, '300000.00'],
			[CORRETOR_ID, true, 0, '0.00'],
		])
		expect([totais.vendas, totais.vgv]).toEqual([1, '300000.00'])
	})

	/**
	 * O contrato que a API de antes assinou com a 0062 já aplicada fica sem vendedor até o backfill
	 * rodar de novo (docs/migrations-pendentes.md). Até lá não é de ninguém: nem de um corretor, nem
	 * do total, que continua a soma das linhas.
	 */
	it('o contrato sem vendedor não conta para ninguém, nem no total', async () => {
		const n = await venda(CORRETOR_ID, '2026-09-10T10:00:00-03:00', '300000.00')
		await db.update(negociacao).set({ vendedorId: null }).where(eq(negociacao.id, n.id))

		const { totais } = await ler('2026-09')

		expect([totais.vendas, totais.vgv]).toEqual([0, '0.00'])
	})

	/**
	 * Task 118: a negociação pode nascer com `corretor_id` de uma Gerente (envio a si mesma). A venda dela
	 * conta no total e a linha aparece, mas `PUT /metas/:id/:mes` só aceita CORRETOR: a linha traz
	 * `recebeMeta: false` para a tela não oferecer "Definir meta".
	 */
	it('a venda da gerente conta e a linha dela vem com recebeMeta falso; a do corretor, verdadeiro', async () => {
		await venda(ADMIN_ID, '2026-09-10T10:00:00-03:00', '300000.00', { percentual: '5.00', valor: '15000.00' })
		await venda(CORRETOR_ID, '2026-09-11T10:00:00-03:00', '100000.00')

		const { corretores, totais } = await ler('2026-09')

		expect(corretores.map(c => [c.id, c.vendas, c.recebeMeta])).toEqual([
			[ADMIN_ID, 1, false],
			[CORRETOR_ID, 1, true],
			[OUTRO_CORRETOR, 0, true],
		])
		expect([totais.vendas, totais.vgv]).toEqual([2, '400000.00'])
	})

	it('só o Gerente lê; o mês fora do formato é recusado', async () => {
		const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
		expect((await erroDe(ler(undefined, corretor))).code).toBe('NAO_AUTORIZADO')
		expect(await erroDe(ler('2026-13'))).toBeInstanceOf(ZodError)
	})
})
