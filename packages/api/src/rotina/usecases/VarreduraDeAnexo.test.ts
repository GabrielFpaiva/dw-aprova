import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { IniciarAnexo } from '@documento/usecases'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY as IDENTIDADE_REGISTRY } from '@identidade/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { documento } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage } from '@shared/storage'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	criarDocumento,
	eventosDe,
	NEGOCIACAO_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { eq, sql } from 'drizzle-orm'
import { RecolherAnexoAbandonado } from './RecolherAnexoAbandonado'
import { RodarRotinaDiaria } from './RodarRotinaDiaria'

const HORA = 60 * 60 * 1000
const AGORA = new Date('2026-09-23T12:00:00Z')
const horasAntes = (horas: number) => new Date(AGORA.getTime() - horas * HORA)

const RELOGIO_FIXO: InstanceRegistry = {
	mock: [],
	integration: [
		{
			token: Relogio,
			instance: class {
				agora = () => AGORA
			},
		},
	],
	real: [],
}

/** O upload real assina uma URL no Supabase; aqui a varredura é o assunto, não o storage. */
const STORAGE_MOCK: InstanceRegistry = {
	mock: [],
	integration: [{ token: DocumentoStorage, instance: MockDocumentoStorage }],
	real: [],
}

const sistema = { sistema: true as const }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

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

const situacaoDe = async (id: string) =>
	(await db.select().from(documento).where(eq(documento.id, id))).at(0)?.situacao

describe('varredura de anexo abandonado', () => {
	let bed: TestBed
	let diaria: RodarRotinaDiaria
	let iniciar: IniciarAnexo

	const enviando = (horas: number) =>
		criarDocumento({
			clienteId: CLIENTE_ID,
			negociacaoId: NEGOCIACAO_ID,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'ENVIANDO',
			origem: 'WHATSAPP',
			anexadoPor: CORRETOR_ID,
			enviadoEm: horasAntes(horas),
		})

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				DOCUMENTO_REGISTRY,
				NEGOCIACAO_REGISTRY,
				CLIENTE_REGISTRY,
				TITULAR_REGISTRY,
				JORNADA_REGISTRY,
				IDENTIDADE_REGISTRY,
				INSTANCE_REGISTRY,
				RELOGIO_FIXO,
				STORAGE_MOCK,
			],
			tables: TABELAS,
		})
		diaria = bed.resolve(RodarRotinaDiaria)
		iniciar = bed.resolve(IniciarAnexo)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		await semearCliente()
		await semearNegociacao(await semearUnidade(randomUUID()))
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('recolhe o ENVIANDO que passou do prazo do token', async () => {
		const doc = await enviando(3)

		const saida = await diaria.execute({}, sistema)

		expect(saida.anexosRecolhidos).toBe(1)
		expect(await situacaoDe(doc.id)).toBe('ABANDONADO')
	})

	it('não toca no que ainda pode terminar', async () => {
		const doc = await enviando(1)

		const saida = await diaria.execute({}, sistema)

		expect(saida.anexosRecolhidos).toBe(0)
		expect(await situacaoDe(doc.id)).toBe('ENVIANDO')
	})

	it('só mexe em ENVIANDO: documento já confirmado fica como está', async () => {
		const doc = await criarDocumento({
			clienteId: CLIENTE_ID,
			negociacaoId: NEGOCIACAO_ID,
			tipo: 'RG_CPF',
			situacao: 'AGUARDANDO_REVISAO',
			enviadoEm: horasAntes(30),
		})

		await diaria.execute({}, sistema)

		expect(await situacaoDe(doc.id)).toBe('AGUARDANDO_REVISAO')
	})

	/**
	 * O motivo de a varredura existir: o `ENVIANDO` abandonado segurava a vaga do índice
	 * `documento_tipo_vivo_unico`. Desde a #103 o `IniciarAnexo` também abandona o preso quando o
	 * corretor manda outro arquivo, então este caso não depende mais dela — mas, depois de recolher,
	 * o tipo continua livre.
	 */
	it('depois de recolher, o mesmo tipo pode ser anexado de novo', async () => {
		await enviando(3)
		const outroArquivo = {
			negociacaoId: NEGOCIACAO_ID,
			tipo: 'COMPROVANTE_RESIDENCIA' as const,
			nomeArquivo: 'comprovante-rescaneado.pdf',
			contentType: 'application/pdf' as const,
			tamanhoBytes: 820_000,
		}

		await diaria.execute({}, sistema)

		const { documentoId } = await iniciar.execute(outroArquivo, corretor)
		expect(documentoId).toBeString()
		expect(await situacaoDe(documentoId)).toBe('ENVIANDO')
	})

	it('grava o evento com autor SISTEMA e as horas de espera', async () => {
		await enviando(5)

		await diaria.execute({}, sistema)

		const [evento] = await eventosDe('recolher_anexo_abandonado')
		expect(evento?.autorTipo).toBe('SISTEMA')
		expect(evento?.clienteId).toBe(CLIENTE_ID)
		expect(evento?.dados).toMatchObject({ horas: 5 })
	})

	it('rodar de novo não recolhe o mesmo duas vezes', async () => {
		await enviando(3)

		await diaria.execute({}, sistema)
		const segunda = await diaria.execute({}, sistema)

		expect(segunda.anexosRecolhidos).toBe(0)
		expect(await eventosDe('recolher_anexo_abandonado')).toHaveLength(1)
	})

	/**
	 * Review da #291: o recolhimento lia o documento sem trava, e a confirmação que fazia o commit no meio era
	 * sobrescrita: o cliente ouvia "enviado", o revisor era avisado, e o documento virava `ABANDONADO`. Lido com a
	 * trava, ele vê o confirmado e a transição recusa (a rotina conta uma falha).
	 */
	it('a confirmação que entra no meio ganha: o recolhimento não a sobrescreve', async () => {
		const doc = await enviando(3)
		let travou!: () => void
		const travada = new Promise<void>(r => {
			travou = r
		})
		let liberar!: () => void
		const portao = new Promise<void>(r => {
			liberar = r
		})
		const confirmacao = db.transaction(async tx => {
			await tx.update(documento).set({ situacao: 'AGUARDANDO_REVISAO' }).where(eq(documento.id, doc.id))
			travou()
			await portao
		})
		await travada

		const recolher = bed
			.resolve<RecolherAnexoAbandonado>(RecolherAnexoAbandonado)
			.execute({ documentoId: doc.id, clienteId: CLIENTE_ID, enviadoEm: horasAntes(3), horas: 3 }, sistema)
			.then(
				() => null,
				(erro: { code?: string }) => erro.code,
			)
		expect(await alguemEsperandoTrava()).toBe(true)
		liberar()
		await confirmacao

		expect(await recolher).toBe('TRANSICAO_DE_DOCUMENTO_INVALIDA')
		expect(await situacaoDe(doc.id)).toBe('AGUARDANDO_REVISAO')
	})
})
