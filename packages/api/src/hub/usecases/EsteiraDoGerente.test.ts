import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { campanhaDeAnuncio, envioDeLead, gastoDiario, metaDeVenda } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarUnidade,
	criarVisita,
	OUTRO_CORRETOR,
	semearCampanha,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { AgendarVisita } from '@visita/usecases'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { EsteiraDoGerente } from './EsteiraDoGerente'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
const AGORA = new Date('2026-09-23T15:00:00-03:00')
const dias = (n: number) => new Date(AGORA.getTime() - n * 86_400_000)

describe('hub · esteira do gerente', () => {
	let bed: TestBed
	const ler = (entrada: object = {}, ctx: object = gerente) =>
		bed.resolve<EsteiraDoGerente>(EsteiraDoGerente).execute(entrada, ctx)

	/** Cliente com lead aceito e em contato: coluna Corretor. */
	const atender = async (dados: { cpf?: string; telefone?: string; atualizadoHa?: number } = {}) => {
		const { atualizadoHa = 1, ...doCliente } = dados
		const c = await criarCliente({
			corretorId: CORRETOR_ID,
			createdAt: dias(60),
			rendaTipo: 'INFORMAL',
			...doCliente,
		})
		await criarLead({
			clienteId: c.id,
			estado: 'CONTATO_REALIZADO',
			createdAt: dias(atualizadoHa),
			updatedAt: dias(atualizadoHa),
		})
		return c
	}
	/** Os quatro tipos de cartão que ficam parados ou não, mais de 3 numa coluna. */
	const encher = async () => {
		for (let i = 0; i < 5; i++) await atender()
		await criarLeadDaCaptura({ createdAt: dias(3) })
		await criarLeadDaCaptura({ createdAt: dias(0) })
	}

	/** Um cliente do corretor com visita marcada, negociação aberta ou contrato assinado no mês. */
	const semear = async (empreendimentoId: string, tipo: 'visita' | 'credito' | 'contrato') => {
		const c = await criarCliente({ corretorId: CORRETOR_ID, createdAt: dias(60) })
		const unidadeId = (await criarUnidade(empreendimentoId)).id
		const dados = { clienteId: c.id, unidadeId, corretorId: CORRETOR_ID, createdAt: dias(5) }
		if (tipo === 'visita') {
			const interesse = await criarInteresse({ clienteId: c.id, unidadeId })
			await criarVisita({ ...dados, interesseId: interesse.id, inicioEm: dias(-1) })
		} else if (tipo === 'credito') await criarNegociacao(dados)
		else
			await criarNegociacao({
				...dados,
				etapa: 'IMOVEL_ENTREGUE',
				contratoAssinadoEm: dias(1),
				vgv: '180000.00',
				encerradaEm: dias(1),
			})
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, VISITA_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => AGORA },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('traz o seu agora, para a tela contar os prazos pelo relógio do servidor', async () => {
		expect((await ler()).agora).toEqual(AGORA)
	})

	it('sem entrada, lê o mês corrente e traz 3 cartões por coluna', async () => {
		await encher()

		const saida = await ler()

		expect(saida.mes).toBe('2026-09')
		expect(saida.colunas.CORRETOR).toMatchObject({ agora: 5, parados: 0 })
		expect(saida.colunas.CORRETOR.cartoes).toHaveLength(3)
		expect(saida.colunas.TRIAGEM).toMatchObject({ agora: 2, noMes: 7, parados: 1 })
		expect(saida.parados).toBe(1)
		expect(saida.contratosNoMes).toBe(0)
		expect(saida.meta).toBeNull()
		expect(saida.corretores.map(c => c.id)).toEqual([CORRETOR_ID, OUTRO_CORRETOR])
	})

	it('cada coluna pede os cartões pelo nome dela, em texto como vem da URL', async () => {
		await encher()

		const saida = await ler({ corretores: '4', triagem: '1000' })

		expect(saida.colunas.CORRETOR.cartoes).toHaveLength(4)
		expect(saida.colunas.TRIAGEM.cartoes).toHaveLength(2)
		for (const invalido of ['2', '1001', '3.5', 'x'])
			expect(await erroDe(ler({ visita: invalido }))).toBeInstanceOf(ZodError)
	})

	it('agendar uma visita leva o cartão de Corretor a Visita', async () => {
		const c = await atender()
		const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
		const interesse = await criarInteresse({
			clienteId: c.id,
			unidadeId,
			corretorId: CORRETOR_ID,
			estado: 'CONTATO_REALIZADO',
		})
		const antes = await ler()

		// a entidade confere o futuro pelo relógio de verdade
		await bed
			.resolve<AgendarVisita>(AgendarVisita)
			.execute(
				{ interesseId: interesse.id, inicioEm: new Date(Date.now() + 86_400_000), local: 'Estande' },
				corretor,
			)
		const depois = await ler()

		expect([antes.colunas.CORRETOR.agora, antes.colunas.VISITA.agora]).toEqual([1, 0])
		expect([depois.colunas.CORRETOR.agora, depois.colunas.VISITA.agora]).toEqual([0, 1])
	})

	it('agora bate com os cartões e parados com os vermelhos quando a coluna vem inteira', async () => {
		await encher()
		await atender({ atualizadoHa: 30 })
		const todos = { triagem: 1000, corretores: 1000, visita: 1000, credito: 1000, contrato: 1000 }

		const saida = await ler(todos)

		for (const coluna of Object.values(saida.colunas)) {
			expect(coluna.cartoes).toHaveLength(coluna.agora)
			expect(coluna.cartoes.filter(c => c.parado)).toHaveLength(coluna.parados)
		}
		const vermelhos = Object.values(saida.colunas).flatMap(c => c.cartoes.filter(k => k.parado))
		expect(vermelhos.length).toBeGreaterThan(0)
		expect(saida.parados).toBe(vermelhos.length)
	})

	it('o lead de anúncio traz campanha e anúncio', async () => {
		await criarLeadDaCaptura({ origem: 'INSTAGRAM', campanha: 'Porto', anuncio: '12 · Vale' })

		const [cartao] = (await ler()).colunas.TRIAGEM.cartoes

		expect(cartao?.origem).toEqual({
			canal: 'INSTAGRAM',
			campanha: 'Porto',
			anuncio: '12 · Vale',
			nomeDaCampanha: null,
		})
	})

	it('a venda do mês conta nos contratos e a meta vem junto', async () => {
		await semear((await criarEmpreendimento()).id, 'contrato')
		await db.insert(metaDeVenda).values({
			id: randomUUID(),
			corretorId: CORRETOR_ID,
			mes: '2026-09',
			quantidade: 4,
			definidaPor: ADMIN_ID,
		})

		const saida = await ler()

		expect([saida.contratosNoMes, saida.colunas.CONTRATO.agora, saida.meta]).toEqual([1, 1, 4])
	})

	it('visita, credito e contrato cortam cada um a sua coluna', async () => {
		const { id } = await criarEmpreendimento()
		for (const tipo of ['visita', 'credito', 'contrato'] as const)
			for (let i = 0; i < 7; i++) await semear(id, tipo)

		const { colunas } = await ler({ visita: '4', credito: '5', contrato: '6' })

		expect([colunas.VISITA, colunas.CREDITO, colunas.CONTRATO].map(c => c.cartoes.length)).toEqual([4, 5, 6])
		expect([colunas.VISITA.agora, colunas.CREDITO.agora, colunas.CONTRATO.agora]).toEqual([7, 7, 7])
	})

	it('os filtros valem; canal desconhecido é ignorado e corretor que não é uuid é recusado', async () => {
		await atender()
		await criarLeadDaCaptura({ origem: 'SITE', createdAt: dias(1) })

		expect((await ler({ canal: 'SITE' })).colunas.CORRETOR.agora).toBe(0)
		expect((await ler({ corretor: OUTRO_CORRETOR })).colunas.CORRETOR.agora).toBe(0)
		expect((await ler({ canal: 'ORKUT' })).colunas.CORRETOR.agora).toBe(1)
		expect(await erroDe(ler({ corretor: 'abc' }))).toBeInstanceOf(ZodError)
	})

	it('diz quem pode ser enviado, a quem, e quem é a gerente que pede', async () => {
		await criarLeadDaCaptura({})

		const saida = await ler()

		expect(saida.colunas.TRIAGEM.cartoes[0]?.podeEnviar).toBe(true)
		expect(saida.paraEnviar.map(u => u.id).sort()).toEqual([CORRETOR_ID, OUTRO_CORRETOR].sort())
		expect(saida.voce?.id).toBe(ADMIN_ID)
	})

	it('traz todo lead que está com a distribuição automática, com qualquer filtro, mês ou corte', async () => {
		const enviar = async (enviadoPor: string | null, expiraEm: Date, corretorDoLead?: string) => {
			const l = await criarLeadDaCaptura({ createdAt: dias(1), responsavelId: corretorDoLead })
			await db.insert(envioDeLead).values({
				id: randomUUID(),
				leadId: l.id,
				corretorId: OUTRO_CORRETOR,
				enviadoPor,
				enviadaEm: new Date(expiraEm.getTime() - 300_000),
				expiraEm,
			})
			return l.id
		}
		const emTresMinutos = new Date(AGORA.getTime() + 180_000)
		const presos = [await enviar(null, emTresMinutos, CORRETOR_ID)]
		for (let i = 0; i < 4; i++) presos.push(await enviar(null, emTresMinutos))
		await enviar(ADMIN_ID, emTresMinutos)
		await enviar(null, AGORA)

		const saida = await ler()

		expect(saida.colunas.CORRETOR.cartoes).toHaveLength(3)
		expect(saida.comADistribuicao.map(l => l.id).sort()).toEqual([...presos].sort())
		expect(saida.comADistribuicao.find(l => l.id === presos[0])).toMatchObject({
			responsavel: { id: CORRETOR_ID },
			envio: {
				situacao: 'AGUARDANDO',
				corretor: 'Outro Corretor',
				expiraEm: emTresMinutos,
				distribuicao: { tentativa: 1, de: 3 },
			},
		})
		const recortada = await ler({ corretor: CORRETOR_ID, canal: 'SITE', mes: '2026-08' })
		expect(recortada.colunas.CORRETOR.agora).toBe(0)
		expect(recortada.comADistribuicao).toHaveLength(5)
	})

	describe('os números de anúncio (task 130.6)', () => {
		const DO_FGTS = { anuncio: '120001 · Use seu FGTS', origem: 'INSTAGRAM' as const, createdAt: dias(1) }

		it('traz as campanhas no ar, o total do mês e o nome da campanha no cartão', async () => {
			await semearCampanha({ gasto: { dia: '2026-09-10', centavos: 5000 } })
			await db.insert(campanhaDeAnuncio).values({ id: '900002', nome: 'Pausada', noAr: false, imagem: null })
			await db.insert(gastoDiario).values({ campanhaId: '900002', dia: '2026-09-11', centavos: 1000 })
			await criarLeadDaCaptura(DO_FGTS)
			await criarLeadDaCaptura({
				campanha: '900001',
				link: 'https://dw/x?utm_campaign=900001',
				createdAt: dias(1),
			})

			const { trafego, colunas } = await ler()

			expect(trafego).toEqual({
				investido: 6000,
				leads: 2,
				custoPorLead: 3000,
				campanhas: [
					{
						id: '900001',
						nome: '[IA] FGTS na entrada',
						imagem: null,
						investido: 5000,
						leads: 2,
						custoPorLead: 2500,
					},
				],
			})
			expect(colunas.TRIAGEM.cartoes.map(c => c.origem.nomeDaCampanha)).toEqual([
				'[IA] FGTS na entrada',
				'[IA] FGTS na entrada',
			])
			expect(JSON.stringify(colunas)).not.toContain('https://dw/x')
		})

		it('some com filtro de corretor ou de origem, e o cartão continua com o nome', async () => {
			await semearCampanha({ gasto: { dia: '2026-09-10', centavos: 5000 } })
			await criarLeadDaCaptura(DO_FGTS)
			const filtrada = await ler({ canal: 'INSTAGRAM' })
			expect(filtrada.trafego).toBeNull()
			expect(filtrada.colunas.TRIAGEM.cartoes[0]?.origem.nomeDaCampanha).toBe('[IA] FGTS na entrada')
			expect((await ler({ corretor: CORRETOR_ID })).trafego).toBeNull()
		})

		it('antes da primeira leitura da Meta, não há números nem nome', async () => {
			await criarLeadDaCaptura(DO_FGTS)
			const { trafego, colunas } = await ler()
			expect(trafego).toBeNull()
			expect(colunas.TRIAGEM.cartoes[0]?.origem).toMatchObject({
				anuncio: DO_FGTS.anuncio,
				nomeDaCampanha: null,
			})
		})
	})

	it('corretor recebe NAO_AUTORIZADO', async () => {
		expect((await erroDe(ler({}, corretor))).code).toBe('NAO_AUTORIZADO')
	})

	it('mês futuro e mês malformado são ZodError', async () => {
		expect((await ler({ mes: '2026-08' })).mes).toBe('2026-08')
		for (const mes of ['2026-10', '2027-01', '2026-13', 'setembro'])
			expect(await erroDe(ler({ mes }))).toBeInstanceOf(ZodError)
	})

	it('a saída não tem cpf, telefone nem renda', async () => {
		await atender({ cpf: '52998224725', telefone: '83911112222' })
		await criarLeadDaCaptura({ telefone: '83933334444' })

		const saida = await ler()

		expect(saida.colunas.CORRETOR.agora + saida.colunas.TRIAGEM.agora).toBe(2)
		const texto = JSON.stringify(saida)
		for (const dado of ['52998224725', '83911112222', '83933334444', 'INFORMAL', 'venceEm'])
			expect(texto).not.toContain(dado)
	})
})
