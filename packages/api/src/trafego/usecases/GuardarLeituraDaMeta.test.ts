import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { Mes } from '@meta/objects'
import { db } from '@shared/db/drizzle'
import { gastoDiario } from '@shared/db/drizzle/schema'
import { TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY } from '@trafego/registry'
import { LeitorDeAnuncios, MockLeitorDeAnuncios, TrafegoRepository } from '@trafego/repositories'
import { GuardarLeituraDaMeta } from './GuardarLeituraDaMeta'

const AGORA = new Date('2026-12-28T10:00:00-03:00')
const UMA_HORA = 3_600_000
const campanha = (id: string, dados: object = {}) => ({
	id,
	nome: `C${id}`,
	noAr: true,
	imagem: null,
	...dados,
})

describe('trafego · guardar a leitura da Meta', () => {
	let bed: TestBed
	let agora: Date
	let leitor: MockLeitorDeAnuncios
	const rodar = () => bed.resolve<GuardarLeituraDaMeta>(GuardarLeituraDaMeta).execute({}, { sistema: true })
	const repo = () => bed.resolve<TrafegoRepository>(TrafegoRepository)
	const gastos = async () =>
		(await db.select().from(gastoDiario))
			.map(g => `${g.campanhaId} ${g.dia} ${g.centavos}`)
			.sort((a, b) => a.localeCompare(b))

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: ['campanha_de_anuncio', 'leitura_da_meta'],
		})
		leitor = new MockLeitorDeAnuncios()
		bed.container.registerInstance(LeitorDeAnuncios as never, leitor)
		bed.container.registerInstance(Relogio as never, { agora: () => agora } as never)
	})
	beforeEach(async () => {
		await bed.reset()
		agora = AGORA
		leitor.pedidos.length = 0
		leitor.resposta = {
			campanhas: [campanha('1'), campanha('2')],
			anuncios: [{ id: '11', campanhaId: '1' }],
			gastos: [
				{ campanhaId: '1', dia: '2026-10-01', centavos: 100 },
				{ campanhaId: '1', dia: '2026-12-27', centavos: 200 },
				{ campanhaId: '2', dia: '2026-12-27', centavos: 300 },
			],
		}
	})
	afterAll(() => bed.destroy())

	it('a primeira pede os meses do seletor; a seguinte, 35 dias antes da última leitura', async () => {
		expect(await rodar()).toEqual({ campanhas: 2, dias: 2 })
		expect(await repo().ultimaLeitura()).toEqual(AGORA)
		// dois meses parada: volta de onde parou, sem buraco
		agora = new Date('2027-02-28T10:00:00-03:00')
		await rodar()
		expect(leitor.pedidos).toEqual(['2025-12-01', '2026-11-23'])
		expect(await repo().ultimaLeitura()).toEqual(agora)
	})

	it('reler troca o gasto da janela, tira o que a Meta não traz mais e não mexe no de antes', async () => {
		await rodar()
		agora = new Date(AGORA.getTime() + UMA_HORA)
		leitor.resposta = {
			campanhas: [campanha('1', { nome: 'Novo nome', imagem: 'https://meta/1.jpg' })],
			anuncios: [{ id: '11', campanhaId: '1' }],
			gastos: [{ campanhaId: '1', dia: '2026-12-27', centavos: 250 }],
		}
		await rodar()
		expect(await gastos()).toEqual(['1 2026-10-01 100', '1 2026-12-27 250'])
		const { catalogo } = await repo().fatos(Mes.de('2026-12'))
		// a que sumiu da Meta fica guardada, fora do ar
		expect(catalogo.campanhas.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
			campanha('1', { nome: 'Novo nome', imagem: 'https://meta/1.jpg' }),
			campanha('2', { noAr: false }),
		])
	})

	it('a Meta fora do ar, ou a gravação que falha no meio, deixa tudo como estava', async () => {
		await rodar()
		const antes = await gastos()
		agora = new Date(AGORA.getTime() + UMA_HORA)
		leitor.resposta = new Error('Meta fora do ar')
		expect(await erroDe(rodar())).toBeInstanceOf(Error)
		// o gasto de campanha desconhecida quebra depois de apagar a janela
		leitor.resposta = {
			campanhas: [],
			anuncios: [],
			gastos: [{ campanhaId: 'sumida', dia: '2026-12-27', centavos: 1 }],
		}
		expect(await erroDe(rodar())).toBeInstanceOf(Error)
		expect(await gastos()).toEqual(antes)
		expect(await repo().ultimaLeitura()).toEqual(AGORA)
		expect((await repo().fatos(Mes.de('2026-12'))).catalogo.campanhas.every(c => c.noAr)).toBe(true)
	})

	it('sem o contexto de sistema, ninguém roda', async () => {
		expect(
			await erroDe(bed.resolve<GuardarLeituraDaMeta>(GuardarLeituraDaMeta).execute({}, {})),
		).toBeInstanceOf(Error)
	})
})
