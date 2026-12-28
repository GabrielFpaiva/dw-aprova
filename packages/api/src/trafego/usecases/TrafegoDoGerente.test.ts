import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Relogio } from '@hub/objects'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	anuncioDaMeta,
	campanhaDeAnuncio,
	conversa,
	gastoDiario,
	leituraDaMeta,
} from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarUnidade,
	criarVisita,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { NAO_IDENTIFICADA } from '@trafego/objects'
import { INSTANCE_REGISTRY } from '@trafego/registry'
import { ZodError } from 'zod'
import { TrafegoDoGerente } from './TrafegoDoGerente'

const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: Papel.GERENTE } }
const AGORA = new Date('2026-12-28T10:00:00-03:00')
const em = (dia: string, hora = '12:00') => new Date(`${dia}T${hora}:00-03:00`)
const FGTS = '900001'
const DO_FGTS = '120001 · Use seu FGTS na entrada'

describe('trafego · a aba da gerente', () => {
	let bed: TestBed
	const ler = (entrada: object = {}, ctx: object = gerente) =>
		bed.resolve<TrafegoDoGerente>(TrafegoDoGerente).execute(entrada, ctx)
	const contar = async (entrada?: object) => (await ler(entrada)).total

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.registerInstance(Relogio as never, { agora: () => AGORA } as never)
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		await db.insert(campanhaDeAnuncio).values({ id: FGTS, nome: '[IA] FGTS', noAr: true, imagem: null })
		await db.insert(anuncioDaMeta).values({ id: '120001', campanhaId: FGTS })
		await db.insert(gastoDiario).values([
			{ campanhaId: FGTS, dia: '2026-11-30', centavos: 9 },
			{ campanhaId: FGTS, dia: '2026-12-01', centavos: 1000 },
			{ campanhaId: FGTS, dia: '2026-12-28', centavos: 2000 },
		])
		await db.insert(leituraDaMeta).values({ em: em('2026-12-28', '09:00') })
	})
	afterAll(() => bed.destroy())

	it('o lead do FGTS cai na linha da campanha, com o gasto do mês', async () => {
		await criarLeadDaCaptura({ anuncio: DO_FGTS, origem: 'INSTAGRAM', createdAt: em('2026-12-10') })
		await criarLeadDaCaptura({
			campanha: '777777',
			link: 'https://dw/x?utm_campaign=777777',
			createdAt: em('2026-12-28', '09:30'),
		})
		// fora da conta: a indicação e o de novembro, às 23h30 de Fortaleza
		await criarLeadDaCaptura({ origem: 'INDICACAO', createdAt: em('2026-12-10') })
		await criarLeadDaCaptura({ anuncio: DO_FGTS, createdAt: em('2026-11-30', '23:30') })

		const lido = await ler()
		expect(lido.campanhas).toHaveLength(2)
		expect(lido.campanhas[0]).toMatchObject({ id: FGTS, investido: 3000, leads: 1, custoPorLead: 3000 })
		expect(lido.campanhas[1]).toMatchObject({ id: NAO_IDENTIFICADA, investido: null, leads: 1 })
		expect(lido.total).toMatchObject({ investido: 3000, leads: 2, custoPorLead: 1500 })
		expect(lido.lidaEm).toEqual(em('2026-12-28', '09:00'))
		expect(await contar({ mes: '2026-11' })).toMatchObject({ investido: 9, leads: 1 })
	})

	it('os dias vão do primeiro até hoje; no mês passado, até o fim', async () => {
		const dezembro = (await ler()).porDia
		expect(dezembro).toHaveLength(28)
		expect([dezembro[0]?.dia, dezembro.at(-1)?.dia]).toEqual(['2026-12-01', '2026-12-28'])
		expect((await ler({ mes: '2026-11' })).porDia).toHaveLength(30)
	})

	it('contato é a conversa do Instagram que começou no mês por um anúncio', async () => {
		const conversar = (dados: Partial<typeof conversa.$inferInsert>) =>
			db.insert(conversa).values({
				id: randomUUID(),
				canal: 'INSTAGRAM',
				contato: randomUUID(),
				estado: 'QUALIFICANDO',
				createdAt: em('2026-12-10'),
				...dados,
			})
		await conversar({ anuncioId: '120001' })
		await conversar({ anuncioId: null })
		await conversar({ anuncioId: '120001', createdAt: em('2026-11-10') })
		expect(await contar()).toMatchObject({ contatos: 1, leads: 0 })
	})

	describe('visitas e contratos de quem chegou no mês', () => {
		let empreendimentoId: string
		beforeEach(async () => {
			empreendimentoId = (await criarEmpreendimento()).id
		})
		const chegar = async () => {
			const { id } = await criarCliente({ corretorId: CORRETOR_ID })
			await criarLead({ clienteId: id, anuncio: DO_FGTS, createdAt: em('2026-12-10') })
			return id
		}
		const visitar = async (clienteId: string, inicioEm: Date, estado: 'REALIZADA' | 'AGENDADA') => {
			const unidadeId = (await criarUnidade(empreendimentoId)).id
			const interesseId = (await criarInteresse({ clienteId, unidadeId })).id
			await criarVisita({ interesseId, clienteId, unidadeId, corretorId: CORRETOR_ID, inicioEm, estado })
		}
		const assinar = async (clienteId: string, quando: Date, cancelada = false) =>
			criarNegociacao({
				clienteId,
				unidadeId: (await criarUnidade(empreendimentoId)).id,
				corretorId: CORRETOR_ID,
				etapa: cancelada ? 'CANCELADA' : 'CONTRATO_ASSINADO',
				contratoAssinadoEm: quando,
				vgv: '180000.00',
				...(cancelada ? { encerradaEm: quando, motivoEncerramento: 'x' } : {}),
			})

		it('conta a pessoa uma vez, só pela visita feita depois de chegar', async () => {
			const veio = await chegar()
			await visitar(veio, em('2026-12-12'), 'REALIZADA')
			await visitar(veio, em('2026-12-15'), 'REALIZADA')
			await visitar(await chegar(), em('2026-12-20'), 'AGENDADA')
			await visitar(await chegar(), em('2026-12-01'), 'REALIZADA')
			expect(await contar()).toMatchObject({ leads: 3, visitas: 1, custoPorVisita: 3000 })
		})

		it('conta o contrato que vale, assinado depois de chegar, mesmo noutro mês', async () => {
			await assinar(await chegar(), em('2027-01-20'))
			await assinar(await chegar(), em('2026-12-20'), true)
			await assinar(await chegar(), em('2026-12-01'))
			expect(await contar()).toMatchObject({ leads: 3, contratos: 1, custoPorContrato: 3000 })
		})
	})

	it('o filtro recorta a leitura', async () => {
		await criarLeadDaCaptura({ anuncio: '888888 · Sumiu', createdAt: em('2026-12-10') })
		expect(await contar({ campanha: FGTS })).toMatchObject({ investido: 3000, leads: 0 })
	})

	it('mês malformado ou no futuro é recusado', async () => {
		for (const mes of ['2026-13', 'dezembro', '2027-01'])
			expect(await erroDe(ler({ mes }))).toBeInstanceOf(ZodError)
	})

	it('só a gerente lê', async () => {
		for (const [id, papel] of [
			[CORRETOR_ID, Papel.CORRETOR],
			[CORRESPONDENTE_ID, Papel.CORRESPONDENTE],
		] as const)
			expect((await erroDe(ler({}, { usuario: { id, email: 'x@dw.com', papel } }))).code).toBe(
				'NAO_AUTORIZADO',
			)
		expect((await erroDe(ler({}, {}))).code).toBe('NAO_AUTENTICADO')
	})
})
