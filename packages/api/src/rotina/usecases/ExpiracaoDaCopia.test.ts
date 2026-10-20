import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY as IDENTIDADE_REGISTRY } from '@identidade/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { db } from '@shared/db/drizzle'
import { eventoPedidoTitular, pedidoTitular } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { CopiaStorage, MockCopiaStorage } from '@shared/storage'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ADMIN_ID,
	criarCliente,
	criarPedidoTitular,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { ExpirarCopiaDoTitular } from '@titular/usecases'
import { eq } from 'drizzle-orm'
import { RodarRotinaDiaria } from './RodarRotinaDiaria'

const DIA = 24 * 60 * 60 * 1000
const AGORA = new Date()
const sistema = { sistema: true as const }

class RelogioFixo extends Relogio {
	agora(): Date {
		return AGORA
	}
}

const FIXOS: InstanceRegistry = {
	mock: [],
	integration: [
		{ token: Relogio, instance: RelogioFixo },
		{ token: CopiaStorage, instance: MockCopiaStorage },
	],
	real: [],
}

describe('rotina diária · a cópia do titular expira', () => {
	let bed: TestBed
	let diaria: RodarRotinaDiaria
	/** Singleton do container: o mesmo bucket que a rotina usa, para semear e conferir o que sobrou. */
	let bucket: MockCopiaStorage

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				TITULAR_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				DOCUMENTO_REGISTRY,
				IDENTIDADE_REGISTRY,
				INSTANCE_REGISTRY,
				FIXOS,
			],
			tables: TABELAS,
		})
		diaria = bed.resolve(RodarRotinaDiaria)
		bucket = bed.resolve<MockCopiaStorage>(CopiaStorage)
	})

	beforeEach(async () => {
		await bed.reset()
		bucket.guardadas.clear()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	/** Um pedido respondido com a cópia gerada `idade` dias atrás, e os dois arquivos no bucket. */
	async function respondidoComCopia(idade: number) {
		const cliente = await criarCliente()
		const geradaEm = new Date(AGORA.getTime() - idade * DIA)
		const id = crypto.randomUUID()
		const chaves = { pdf: `copia/${id}/g.pdf`, zip: `copia/${id}/g.zip` }
		await criarPedidoTitular({
			id,
			clienteId: cliente.id,
			registradoPor: ADMIN_ID,
			estado: 'RESPONDIDO',
			meioConfirmacao: 'CONTATO_CADASTRADO',
			encerradoEm: geradaEm,
			respostaEmail: 'ENVIADO',
			copiaChavePdf: chaves.pdf,
			copiaChaveZip: chaves.zip,
			copiaGeradaEm: geradaEm,
			copiaExpiraEm: new Date(geradaEm.getTime() + 7 * DIA),
		})
		for (const chave of [chaves.pdf, chaves.zip]) {
			bucket.guardadas.set(chave, {
				bytes: new Uint8Array([1]),
				contentType: 'application/pdf',
				criadoEm: geradaEm,
			})
		}
		return { id, chaves }
	}

	it('passados 7 dias, a cópia sai do pedido e do bucket, com evento sem autor', async () => {
		const vencida = await respondidoComCopia(8)
		const viva = await respondidoComCopia(2)

		const saida = await diaria.execute({}, sistema)

		expect(saida.copiasExpiradas).toBe(1)
		expect(bucket.guardadas.has(vencida.chaves.pdf)).toBe(false)
		expect(bucket.guardadas.has(viva.chaves.pdf)).toBe(true)

		const [linha] = await db.select().from(pedidoTitular).where(eq(pedidoTitular.id, vencida.id))
		expect(linha?.copiaChavePdf).toBeNull()
		const eventos = await db
			.select()
			.from(eventoPedidoTitular)
			.where(eq(eventoPedidoTitular.pedidoId, vencida.id))
		expect(eventos.find(e => e.tipo === 'COPIA_EXPIRADA')?.autorId).toBeNull()
		expect(await eventosDe('expirar_copia_do_titular')).toHaveLength(1)
	})

	it('duas expirações do mesmo pedido: a segunda é pulada, sem falha e sem segundo registro', async () => {
		const vencida = await respondidoComCopia(8)
		const expirar = bed.resolve<ExpirarCopiaDoTitular>(ExpirarCopiaDoTitular)

		expect(await expirar.execute({ pedidoId: vencida.id, agora: AGORA }, sistema)).toEqual({ expirada: true })
		// A segunda chega depois, como uma rotina que listou o pedido antes da primeira terminar.
		const erro = await erroDe(expirar.execute({ pedidoId: vencida.id, agora: AGORA }, sistema))
		expect(erro.code).toBe('COPIA_JA_EXPIRADA')
		expect(await eventosDe('expirar_copia_do_titular')).toHaveLength(1)
	})

	it('mais de mil órfãos saem em lotes de até mil — o storage recusa remoção maior', async () => {
		const pasta = `copia/${crypto.randomUUID()}`
		const antigo = new Date(AGORA.getTime() - 2 * DIA)
		for (let i = 0; i < 2500; i++) {
			bucket.guardadas.set(`${pasta}/g${i}.pdf`, {
				bytes: new Uint8Array([1]),
				contentType: 'application/pdf',
				criadoEm: antigo,
			})
		}
		bucket.removidas.length = 0

		const saida = await diaria.execute({}, sistema)

		expect(saida.copiasOrfas).toBe(2500)
		expect(bucket.removidas).toEqual([1000, 1000, 500])
		expect(bucket.guardadas.size).toBe(0)
	})

	it('a segunda rodada não expira de novo', async () => {
		await respondidoComCopia(8)
		await diaria.execute({}, sistema)
		expect((await diaria.execute({}, sistema)).copiasExpiradas).toBe(0)
	})

	it('órfão com mais de um dia sai do bucket; o recente e o do pedido vivo ficam', async () => {
		const viva = await respondidoComCopia(2)
		const antigo = new Date(AGORA.getTime() - 2 * DIA)
		bucket.guardadas.set(`copia/${viva.id}/geracao-que-falhou.zip`, {
			bytes: new Uint8Array([1]),
			contentType: 'application/zip',
			criadoEm: antigo,
		})
		bucket.guardadas.set(`copia/${crypto.randomUUID()}/sem-pedido.pdf`, {
			bytes: new Uint8Array([1]),
			contentType: 'application/pdf',
			criadoEm: antigo,
		})
		const recente = `copia/${crypto.randomUUID()}/subindo-agora.pdf`
		bucket.guardadas.set(recente, {
			bytes: new Uint8Array([1]),
			contentType: 'application/pdf',
			criadoEm: AGORA,
		})

		const saida = await diaria.execute({}, sistema)

		expect(saida.copiasOrfas).toBe(2)
		expect([...bucket.guardadas.keys()].sort()).toEqual([viva.chaves.pdf, viva.chaves.zip, recente].sort())
	})
})
