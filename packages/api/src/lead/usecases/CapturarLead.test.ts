import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { EstadoLead, OrigemDoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { cliente, lead } from '@shared/db/drizzle/schema'
import { CORRETOR_ID, eventosDe, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { sql } from 'drizzle-orm'
import { ZodError } from 'zod'
import { CapturarLead } from './CapturarLead'

const LINK = 'https://dwimoveisjp.com.br/quero?utm_source=instagram&utm_campaign=jardins&utm_content=video-01'

const pedido = (extra: Record<string, unknown> = {}) => ({
	nome: 'Carla Mendes',
	telefone: '(83) 99876-5432',
	...extra,
})

/**
 * A página de captura (task 61) grava o lead antes do CPF: nome, WhatsApp e de onde a pessoa veio (task
 * 60, decisões 3 e 4 da supertask de 29/09). Sem sessão; o lead cai na fila do Gerente.
 */
describe('CapturarLead', () => {
	let bed: TestBed
	let usecase: CapturarLead

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(CapturarLead)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
		await db.execute(sql`update usuario set codigo_corretor = 'ABC234' where id = ${OUTRO_CORRETOR}`)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('roda sem sessão e grava o lead em NOVO, sem cliente, com o contato e a origem', async () => {
		const saida = await usecase.execute(
			pedido({
				origem: OrigemDoLead.INSTAGRAM,
				campanha: 'jardins',
				anuncio: 'video-01',
				link: LINK,
				corretor: 'abc234',
			}),
			{},
		)

		expect(saida).toEqual({ recebido: true })
		const [linha] = await db.select().from(lead)
		expect(linha).toMatchObject({
			clienteId: null,
			estado: EstadoLead.NOVO,
			nome: 'Carla Mendes',
			telefone: '83998765432',
			origem: OrigemDoLead.INSTAGRAM,
			campanha: 'jardins',
			anuncio: 'video-01',
			link: LINK,
			corretorOrigemId: OUTRO_CORRETOR,
		})
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('só nome e WhatsApp bastam', async () => {
		await usecase.execute(pedido(), {})

		const [linha] = await db.select().from(lead)
		expect([linha?.origem, linha?.campanha, linha?.anuncio, linha?.link, linha?.corretorOrigemId]).toEqual([
			null,
			null,
			null,
			null,
			null,
		])
	})

	it('código de corretor que não existe não impede a captura: fica sem corretor de origem', async () => {
		await usecase.execute(pedido({ corretor: 'NAOEXISTE' }), {})

		const [linha] = await db.select().from(lead)
		expect(linha?.corretorOrigemId).toBeNull()
	})

	/** O formulário mandado de novo não vira um segundo lead, e a resposta não conta que já havia um. */
	it('o mesmo WhatsApp de novo responde igual e não duplica; a origem do primeiro fica', async () => {
		await usecase.execute(pedido({ origem: OrigemDoLead.INSTAGRAM }), {})
		const segunda = await usecase.execute(pedido({ origem: OrigemDoLead.FACEBOOK, nome: 'Carla M.' }), {})

		expect(segunda).toEqual({ recebido: true })
		const linhas = await db.select().from(lead)
		expect(linhas).toHaveLength(1)
		expect([linhas[0]?.origem, linhas[0]?.nome]).toEqual([OrigemDoLead.INSTAGRAM, 'Carla Mendes'])
	})

	/**
	 * Review da #183: o WhatsApp copiado do perfil vem com o DDI ("+55 83 99876-5432"), e o TelefoneSchema
	 * (até 11 dígitos) o recusava. Só o 55 na frente de 12–13 dígitos é o DDI: 55 também é DDD (RS), e o
	 * número de 10–11 dígitos que começa com 55 fica como veio.
	 */
	it('tira o DDI 55 do WhatsApp internacional, e não mexe no DDD 55', async () => {
		for (const telefone of ['+55 83 99876-5432', '+55 (83) 3241-5432', '(55) 99876-5432', '(55) 3241-5432']) {
			await usecase.execute(pedido({ telefone }), {})
		}

		const telefones = (await db.select().from(lead)).map(l => l.telefone).sort()
		expect(telefones).toEqual(['5532415432', '55998765432', '8332415432', '83998765432'])
	})

	it('recusa pelo schema o que a página não manda: nome curto, telefone sem DDD, link que não é http', async () => {
		for (const errado of [
			{ nome: ' x ' },
			{ nome: 'x'.repeat(121) },
			{ telefone: '99876-543' },
			// com o DDI, dígito a mais continua recusado
			{ telefone: '+55 83 99876-54321' },
			{ origem: 'TIKTOK' },
			{ campanha: 'x'.repeat(121) },
			{ link: 'javascript:alert(1)' },
			{ link: `https://dw.com/${'x'.repeat(2000)}` },
		]) {
			expect(await erroDe(usecase.execute(pedido(errado), {}))).toBeInstanceOf(ZodError)
		}
		expect(await db.select().from(lead)).toHaveLength(0)
	})

	it('deixa um evento no lead, sem nome, telefone nem link', async () => {
		await usecase.execute(pedido({ origem: OrigemDoLead.SITE, link: LINK, corretor: 'ABC234' }), {})

		const eventos = await eventosDe('capturar_lead')
		expect(eventos).toHaveLength(1)
		expect(eventos[0]).toMatchObject({
			entidade: 'lead',
			clienteId: null,
			autorTipo: 'SISTEMA',
			dados: { novo: true, origem: OrigemDoLead.SITE, corretorOrigemId: OUTRO_CORRETOR },
		})
		const gravado = JSON.stringify(eventos[0]?.dados)
		for (const pessoal of ['Carla', '83998765432', 'dwimoveisjp']) expect(gravado).not.toContain(pessoal)
	})

	it('o repetido também deixa evento, dizendo que não era novo', async () => {
		await usecase.execute(pedido(), {})
		await usecase.execute(pedido(), {})

		expect((await eventosDe('capturar_lead')).map(e => e.dados)).toEqual([
			{ novo: true, origem: null },
			{ novo: false, origem: null },
		])
	})

	it('não depende do corretor da sessão: um corretor logado também só grava o lead', async () => {
		const ctx = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: 'CORRETOR' } }
		await usecase.execute(pedido(), ctx as never)

		const [linha] = await db.select().from(lead)
		expect(linha?.corretorOrigemId).toBeNull()
	})
})
