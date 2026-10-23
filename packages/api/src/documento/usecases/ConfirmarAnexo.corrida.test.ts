import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import {
	ADMIN_ID,
	CORRETOR_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { sql } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { ConfirmarAnexo } from './ConfirmarAnexo'
import { IniciarAnexo } from './IniciarAnexo'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/** Espera até alguma sessão do banco estar parada numa trava de outra (o "começou no meio"). */
const alguemEsperandoTrava = async (timeoutMs = 3000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(r => setTimeout(r, 25))
	}
	return false
}

const entrada = () => ({
	tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
	nomeArquivo: 'comprovante de residência.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1_400_000,
})

/**
 * Mock de repositório não arbitra corrida: só o Postgres de verdade tem a trava de linha e o índice,
 * daí `TestBed.create('integration', ...)`. Quem serializa as duas chamadas é a trava da negociação
 * (`findByIdTravada`, antes do `findVivoDoTipo`): a segunda espera a primeira gravar e então vê o
 * documento vivo. O índice único parcial `documento_tipo_vivo_unico` é a última defesa. O storage só
 * entra depois da transação, e o `MockDocumentoStorage` tira o Supabase da pergunta.
 */
describe('IniciarAnexo · corrida', () => {
	let testBed: TestBed
	let usecase: IniciarAnexo
	let negociacaoId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [DOCUMENTO_REGISTRY, NEGOCIACAO_REGISTRY, CLIENTE_REGISTRY, SHARED_REGISTRY],
			tables: TABELAS,
		})
		testBed.container.register(DocumentoStorage as unknown as InjectionToken<DocumentoStorage>, {
			useValue: new MockDocumentoStorage(),
		})
		usecase = testBed.resolve(IniciarAnexo)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		await semearCliente()
		await semearUnidade(UNIDADE)
		negociacaoId = await semearNegociacao(UNIDADE)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('dois anexos simultâneos mantêm uma só intenção, e o pedido pode ser retomado', async () => {
		const resultados = await Promise.allSettled([
			usecase.execute({ negociacaoId, ...entrada() }, corretor),
			usecase.execute({ negociacaoId, ...entrada() }, corretor),
		])

		const ganhos = resultados.filter(r => r.status === 'fulfilled')
		const perdas = resultados.filter(r => r.status === 'rejected')

		expect(ganhos.length).toBeGreaterThanOrEqual(1)
		for (const perda of perdas) expect(perda.reason.code).toBe('DOCUMENTO_JA_ANEXADO')
		const retomado = await usecase.execute({ negociacaoId, ...entrada() }, corretor)
		for (const ganho of ganhos) expect(ganho.value.documentoId).toBe(retomado.documentoId)
	})
})

/**
 * Review da #201: o Gerente só anexa em negociação viva, e a confirmação lia a negociação sem trava. O
 * encerramento que entrava no meio passava despercebido e o documento abria para revisão numa negociação
 * já encerrada. A confirmação trava a negociação antes do documento, e espera quem a encerra.
 */
describe('ConfirmarAnexo · Gerente × encerramento', () => {
	let testBed: TestBed
	let iniciar: IniciarAnexo
	let confirmar: ConfirmarAnexo
	let storage: MockDocumentoStorage
	let negociacaoId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [DOCUMENTO_REGISTRY, NEGOCIACAO_REGISTRY, CLIENTE_REGISTRY, SHARED_REGISTRY],
			tables: TABELAS,
		})
		// o arquivo "no storage" sem o Supabase: a pergunta aqui é a trava, não o upload
		storage = new MockDocumentoStorage()
		testBed.container.register(DocumentoStorage as unknown as InjectionToken<DocumentoStorage>, {
			useValue: storage,
		})
		iniciar = testBed.resolve(IniciarAnexo)
		confirmar = testBed.resolve(ConfirmarAnexo)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		await semearCliente()
		await semearUnidade(UNIDADE)
		negociacaoId = await semearNegociacao(UNIDADE)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('a negociação encerrada no meio da confirmação: espera o encerramento e recusa', async () => {
		const { documentoId } = await iniciar.execute({ negociacaoId, ...entrada() }, gerente)
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'application/pdf',
		})

		let confirmacao: Promise<string | null> = Promise.resolve(null)
		await db.transaction(async tx => {
			// o molde do encerramento (`AvancarEtapa`): a negociação travada, e só depois a etapa terminal
			await tx.execute(sql`select id from negociacao where id = ${negociacaoId} for update`)
			confirmacao = confirmar.execute({ id: documentoId }, gerente).then(
				() => null,
				(e: BaseError) => e.code,
			)
			expect(await alguemEsperandoTrava()).toBe(true)
			await tx.execute(sql`
				update negociacao set etapa = 'IMOVEL_ENTREGUE', encerrada_em = now(),
					acesso_corretor_ate = now() + interval '30 days'
				where id = ${negociacaoId}
			`)
		})

		expect(await confirmacao).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})
})
