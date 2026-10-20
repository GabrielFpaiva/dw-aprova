import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { db } from '@shared/db/drizzle'
import { cliente, documento, negociacao } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage } from '@shared/storage'
import {
	CLIENTE_ID,
	eventosDe,
	NEGOCIACAO_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { ConfirmarEnvioDaLeva } from './ConfirmarEnvioDaLeva'
import { IniciarEnvioDaLeva } from './IniciarEnvioDaLeva'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
/** Uma vaga da segunda leva (task 105): a certidão do solteiro. O extrato do informal passou para a primeira. */
const CERTIDAO = {
	tipo: TipoDocumento.CERTIDAO_NASCIMENTO,
	nomeArquivo: 'certidao.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 120_000,
}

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

/**
 * Uma transação de fora que trava a negociação (como o anexo do Hub e o encerramento), faz a escrita dela e só faz o
 * commit quando o teste manda: o usecase do app começa no meio e espera a trava.
 */
async function porFora(escrever: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<void>) {
	let travou!: () => void
	const travada = new Promise<void>(r => {
		travou = r
	})
	let liberar!: () => void
	const portao = new Promise<void>(r => {
		liberar = r
	})
	const transacao = db.transaction(async tx => {
		await tx.execute(sql`select 1 from negociacao where id = ${NEGOCIACAO_ID} for update`)
		await escrever(tx)
		travou()
		await portao
	})
	await travada
	return {
		commit: async () => {
			liberar()
			await transacao
		},
	}
}

const codigoDe = (p: Promise<unknown>) =>
	p.then(
		() => null,
		(erro: { code?: string }) => erro.code ?? String(erro),
	)

/**
 * As corridas de Meus documentos que o placar da #291 apontou sem teste: o Mock não arbitra nenhuma delas, só a trava
 * da negociação no Postgres.
 */
describe('Meus documentos · corridas contra o Postgres', () => {
	let testBed: TestBed
	let iniciar: IniciarEnvioDaLeva
	let confirmar: ConfirmarEnvioDaLeva
	let storage: MockDocumentoStorage

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [DOCUMENTO_REGISTRY, NEGOCIACAO_REGISTRY, CLIENTE_REGISTRY, SHARED_REGISTRY],
			tables: TABELAS,
		})
		storage = new MockDocumentoStorage()
		testBed.container.register(DocumentoStorage as unknown as InjectionToken<DocumentoStorage>, {
			useValue: storage,
		})
		iniciar = testBed.resolve(IniciarEnvioDaLeva)
		confirmar = testBed.resolve(ConfirmarEnvioDaLeva)
	})

	beforeEach(async () => {
		await testBed.reset()
		storage.enviados.clear()
		await semearEquipeCompleta()
		await semearCliente()
		await db
			.update(cliente)
			.set({ rendaTipo: 'INFORMAL', estadoCivil: 'SOLTEIRO' })
			.where(eq(cliente.id, CLIENTE_ID))
		await semearUnidade(UNIDADE)
		await semearNegociacao(UNIDADE)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o envio abandonado pelo Hub no meio da confirmação: ENVIO_ABANDONADO, e nada entra em revisão (I2)', async () => {
		const { documentoId } = await iniciar.execute(CERTIDAO, { clienteId: CLIENTE_ID })
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(120_000),
			contentType: 'application/pdf',
		})

		// o anexo do Hub de outro arquivo na mesma vaga: trava a negociação e abandona o envio do app
		const hub = await porFora(async tx => {
			await tx.update(documento).set({ situacao: 'ABANDONADO' }).where(eq(documento.id, documentoId))
		})
		const resultado = codigoDe(confirmar.execute({ id: documentoId }, { clienteId: CLIENTE_ID }))
		expect(await alguemEsperandoTrava()).toBe(true)
		await hub.commit()

		expect(await resultado).toBe('ENVIO_ABANDONADO')
		const [linha] = await db.select().from(documento).where(eq(documento.id, documentoId))
		expect(linha?.situacao).toBe('ABANDONADO')
		expect(await eventosDe('confirmar_documento_da_leva')).toEqual([])
	})

	it('a negociação que se encerra entre a leitura e a trava: NEGOCIACAO_NAO_ENCONTRADA, e nenhum documento nasce', async () => {
		const encerramento = await porFora(async tx => {
			await tx
				.update(negociacao)
				.set({
					etapa: 'CANCELADA',
					encerradaEm: new Date(),
					acessoCorretorAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
					motivoEncerramento: 'cliente desistiu',
				})
				.where(eq(negociacao.id, NEGOCIACAO_ID))
		})
		const resultado = codigoDe(iniciar.execute(CERTIDAO, { clienteId: CLIENTE_ID }))
		expect(await alguemEsperandoTrava()).toBe(true)
		await encerramento.commit()

		expect(await resultado).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		expect(await db.select().from(documento).where(eq(documento.clienteId, CLIENTE_ID))).toEqual([])
		expect(await eventosDe('iniciar_envio_da_leva')).toEqual([])
	})
})
