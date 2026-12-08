import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { deflateSync } from 'node:zlib'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { INSTANCE_REGISTRY } from '@identidade/registry'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { db } from '@shared/db/drizzle'
import { notificacao, preAnalise, regraOperacional } from '@shared/db/drizzle/schema'
import { DOCUMENTO_DE_TESTE, type MockProvaDeVidaProvider, ProvaDeVidaProvider } from '@shared/provaDeVida'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage, type StorageErrors } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, criarCorrespondente, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { PDFDocument } from 'pdf-lib'
import { RegistrarIdentidade } from './RegistrarIdentidade'

const CTX = { clienteId: CLIENTE_ID }
const base64 = (b: Uint8Array) => Buffer.from(b).toString('base64')
const FOTO = base64(DOCUMENTO_DE_TESTE)
const SCORES = { similaridade: 0.61, antispoof: 0.8, liveness: 0.99 }
const corpo = (
	resultado: 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO' = 'CONFIRMADO',
	fotos = { frente: FOTO, verso: FOTO },
) => ({
	consentimento: { versao: TERMOS_VIGENTES },
	resultado,
	scores: SCORES,
	...fotos,
})

/** Um PNG de ruído de `lado` × `lado`: não comprime, então o PDF fica do tamanho dele (J6, limite do arquivo). */
function pngDeRuido(lado: number): Uint8Array {
	const pedaco = (tipo: string, dados: Uint8Array) => {
		const c = new Uint8Array([...new TextEncoder().encode(tipo), ...dados])
		const n = new DataView(new ArrayBuffer(4))
		n.setUint32(0, dados.length)
		const crc = new DataView(new ArrayBuffer(4))
		crc.setUint32(0, Bun.hash.crc32(c))
		return [...new Uint8Array(n.buffer), ...c, ...new Uint8Array(crc.buffer)]
	}
	const ihdr = new DataView(new ArrayBuffer(13))
	ihdr.setUint32(0, lado)
	ihdr.setUint32(4, lado)
	ihdr.setUint8(8, 8) // 8 bits
	ihdr.setUint8(9, 2) // RGB
	const linhas = new Uint8Array(lado * (1 + lado * 3))
	for (let i = 0; i < linhas.length; i += 65536) crypto.getRandomValues(linhas.subarray(i, i + 65536))
	for (let y = 0; y < lado; y++) linhas[y * (1 + lado * 3)] = 0 // filtro "nenhum" em cada linha
	return Uint8Array.from([
		0x89,
		0x50,
		0x4e,
		0x47,
		0x0d,
		0x0a,
		0x1a,
		0x0a,
		...pedaco('IHDR', new Uint8Array(ihdr.buffer)),
		...pedaco('IDAT', deflateSync(linhas)),
		...pedaco('IEND', new Uint8Array()),
	])
}

describe('a identidade do celular na jornada', () => {
	let bed: TestBed
	let registrar: RegistrarIdentidade
	let provaDeVida: MockProvaDeVidaProvider
	let storage: MockDocumentoStorage
	let jornadas: JornadaRepository
	let documentos: DocumentoRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				DOCUMENTO_REGISTRY,
				INSTANCE_REGISTRY,
				// o RG novo reavalia a pré-análise (task 106.5): os repositórios da escolha e dos fatos
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				PRE_ANALISE_REGISTRY,
			],
			tables: TABELAS,
		})
		// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
		bed.container.registerSingleton(DocumentoStorage as any, MockDocumentoStorage)
		registrar = bed.resolve(RegistrarIdentidade)
		provaDeVida = bed.resolve(ProvaDeVidaProvider)
		storage = bed.resolve(DocumentoStorage)
		jornadas = bed.resolve(JornadaRepository)
		documentos = bed.resolve(DocumentoRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		provaDeVida.configurado = true
		storage.enviados.clear()
		storage.falharAoEnviar = null
		const j = Jornada.create({ clienteId: CLIENTE_ID })
		j.liberadaSemConsulta()
		await jornadas.save(j)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const estado = async () => (await jornadas.findByClienteId(CLIENTE_ID))?.estado
	const documentosRg = async () =>
		(await documentos.findDoCliente(CLIENTE_ID)).filter(d => d.tipo === TipoDocumento.RG_CPF)
	const codigo = async (p: Promise<unknown>) => ((await p.catch(e => e)) as BaseError<string>).code
	const comLog = async (fn: () => Promise<unknown>) => {
		const linhas: string[] = []
		const original = console.error
		console.error = (...partes: unknown[]) => void linhas.push(partes.map(String).join(' '))
		try {
			await fn()
		} finally {
			console.error = original
		}
		return linhas.join('\n')
	}

	it('confirmado: IDENTIDADE_CONFIRMADA e um RG_CPF em PDF do app, com frente e verso, aguardando revisão', async () => {
		expect(await registrar.execute(corpo(), CTX)).toEqual({ situacao: 'CONFIRMADO' })
		expect(await estado()).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		const [rg] = await documentosRg()
		expect(rg?.origem).toBe(OrigemDocumento.APP)
		expect(rg?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
		expect(rg?.contentType).toBe('application/pdf')
		expect(rg?.negociacaoId).toBeNull()
		const pdf = await PDFDocument.load(storage.enviados.get(rg?.chave as string)?.bytes as Uint8Array)
		expect(pdf.getPageCount()).toBe(2)
	})

	it('rosto não confirmado: FACE_FALHOU, sem documento e nada no bucket', async () => {
		expect(await registrar.execute(corpo('ROSTO_NAO_CONFIRMADO'), CTX)).toEqual({
			situacao: 'ROSTO_NAO_CONFIRMADO',
		})
		expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
		expect(await documentosRg()).toHaveLength(0)
		expect(storage.enviados.size).toBe(0)
	})

	it('imagem que não é JPEG nem PNG: DOCUMENTO_NAO_CONFIRMADO e FACE_FALHOU', async () => {
		const texto = base64(new TextEncoder().encode('não é imagem'))
		expect(await registrar.execute(corpo('CONFIRMADO', { frente: texto, verso: FOTO }), CTX)).toEqual({
			situacao: 'DOCUMENTO_NAO_CONFIRMADO',
		})
		expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
		expect(await documentosRg()).toHaveLength(0)
	})

	it('imagem acima de BYTES_DA_FOTO_DO_DOCUMENTO: a entrada é recusada antes de tudo', async () => {
		const grande = base64(new Uint8Array(2 * 1024 * 1024 + 1024))
		const erro = await registrar
			.execute(corpo('CONFIRMADO', { frente: grande, verso: FOTO }), CTX)
			.catch(e => e)
		expect((erro as Error).name).toBe('ZodError')
		expect(storage.enviados.size).toBe(0)
	})

	it('a 2026-12 e a 2026-12.2 valem como aceite do rosto: a troca dos termos não trava ninguém', async () => {
		// a segunda passa pelos termos e para adiante, porque a jornada já andou com a primeira
		for (const versao of ['2026-12', '2026-12.2']) {
			const comVersao = { ...corpo(), consentimento: { versao } }
			const r = (await registrar.execute(comVersao, CTX).catch(e => e)) as { code?: string }
			expect(r.code).not.toBe('TERMOS_DESATUALIZADOS')
		}
	})

	it('consentimento de versão antiga: TERMOS_DESATUALIZADOS, antes de qualquer upload', async () => {
		const velho = { ...corpo(), consentimento: { versao: '2026-10' } }
		expect(await codigo(registrar.execute(velho, CTX))).toBe('TERMOS_DESATUALIZADOS')
		expect(storage.enviados.size).toBe(0)
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('sem IDENTIDADE_NO_CELULAR: PROVA_DE_VIDA_NAO_CONFIGURADA', async () => {
		provaDeVida.configurado = false
		expect(await codigo(registrar.execute(corpo(), CTX))).toBe('PROVA_DE_VIDA_NAO_CONFIGURADA')
		expect(storage.enviados.size).toBe(0)
	})

	it('a jornada que já não espera a identidade: TRANSICAO_INVALIDA e o arquivo sai do bucket (Review Focus 3)', async () => {
		const j = (await jornadas.findByClienteId(CLIENTE_ID)) as Jornada
		j.identidadeDecidida(true)
		await jornadas.save(j)
		expect(await codigo(registrar.execute(corpo(), CTX))).toBe('TRANSICAO_INVALIDA')
		expect(await documentosRg()).toHaveLength(0)
		expect(storage.enviados.size).toBe(0)
	})

	it('duas chamadas juntas decidem uma vez: a segunda recebe TRANSICAO_INVALIDA e não deixa arquivo no bucket (Review Focus 2)', async () => {
		const [a, b] = await Promise.allSettled([
			registrar.execute(corpo(), CTX),
			registrar.execute(corpo(), CTX),
		])
		const resultados = [a, b].map(r =>
			r.status === 'fulfilled' ? r.value.situacao : (r.reason as BaseError<string>).code,
		)
		expect(resultados.sort()).toEqual(['CONFIRMADO', 'TRANSICAO_INVALIDA'])
		expect(await documentosRg()).toHaveLength(1)
		expect(storage.enviados.size).toBe(1)
		expect(await eventosDe('registrar_identidade')).toHaveLength(1)
	})

	describe('o storage que falha ao guardar o documento', () => {
		it('falha que passa sozinha (rede): o erro sobe, nada muda, e a próxima tentativa entra', async () => {
			storage.falharAoEnviar = new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
				causa: 'fetch failed',
			})
			const log = await comLog(async () =>
				expect(await codigo(registrar.execute(corpo(), CTX))).toBe('FALHA_NO_ARMAZENAMENTO'),
			)
			expect(log).toContain('FALHA_NO_ARMAZENAMENTO')
			expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
			storage.falharAoEnviar = null
			expect(await registrar.execute(corpo(), CTX)).toEqual({ situacao: 'CONFIRMADO' })
		})

		it('recusa permanente (o limite do bucket): DOCUMENTO_NAO_CONFIRMADO, FACE_FALHOU e log com o motivo', async () => {
			storage.falharAoEnviar = new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
				status: 413,
				message: 'The object exceeded the maximum allowed size',
			})
			const log = await comLog(async () =>
				expect(await registrar.execute(corpo(), CTX)).toEqual({ situacao: 'DOCUMENTO_NAO_CONFIRMADO' }),
			)
			expect(log).toContain('413')
			expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
			expect(await documentosRg()).toHaveLength(0)
		})

		it('o PDF acima do limite vigente nem vai ao storage: DOCUMENTO_NAO_CONFIRMADO', async () => {
			await db.insert(regraOperacional).values({ tamanhoMaximoMb: 1 })
			const ruido = base64(pngDeRuido(700))
			const log = await comLog(async () =>
				expect(await registrar.execute(corpo('CONFIRMADO', { frente: ruido, verso: FOTO }), CTX)).toEqual({
					situacao: 'DOCUMENTO_NAO_CONFIRMADO',
				}),
			)
			expect(log).toContain('limite')
			expect(storage.enviados.size).toBe(0)
			expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
		})

		it('a configuração do storage (credencial, bucket): o erro sobe com ALERTA no log, e nada muda', async () => {
			for (const falha of [
				new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { status: 403, message: 'Forbidden' }),
				new BaseError<StorageErrors>('ARQUIVO_NAO_ENCONTRADO', { path: 'documento/x' }),
			]) {
				storage.falharAoEnviar = falha
				const log = await comLog(async () =>
					expect(await codigo(registrar.execute(corpo(), CTX))).toBe(falha.code),
				)
				expect(log).toContain('ALERTA')
				expect(log).not.toContain('documento/')
				expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
			}
		})
	})

	describe('o arquivo que não virou documento não fica no bucket (revisão da #292)', () => {
		it('a transação que falha depois do upload apaga o arquivo e não muda nada', async () => {
			const salvar = jornadas.save.bind(jornadas)
			jornadas.save = async () => {
				throw new Error('o banco caiu no meio')
			}
			try {
				const erro = await registrar.execute(corpo(), CTX).catch(e => e)
				expect((erro as Error).message).toBe('o banco caiu no meio')
			} finally {
				jornadas.save = salvar
			}
			expect(storage.enviados.size).toBe(0)
			expect(await documentosRg()).toHaveLength(0)
			expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
		})

		it('o remove que falha vai ao log com a chave, para limpar à mão', async () => {
			const salvar = jornadas.save.bind(jornadas)
			const remover = storage.remove.bind(storage)
			jornadas.save = async () => {
				throw new Error('o banco caiu no meio')
			}
			storage.remove = async () => {
				throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { status: 503 })
			}
			let log = ''
			try {
				log = await comLog(() => registrar.execute(corpo(), CTX).catch(() => {}))
			} finally {
				jornadas.save = salvar
				storage.remove = remover
			}
			const [chave] = [...storage.enviados.keys()]
			expect(chave).toStartWith('documento/')
			expect(log).toContain(chave as string)
			expect(log).toContain('apagar à mão')
		})
	})

	it('a auditoria leva resultado, scores e consentimento, com o cliente de autor, e nunca imagem nem CPF', async () => {
		await registrar.execute(corpo(), CTX)
		const [evento] = await eventosDe('registrar_identidade')
		expect([evento?.autorTipo, evento?.autorId]).toEqual(['CLIENTE', CLIENTE_ID])
		expect(Object.keys(evento?.dados as object).sort()).toEqual([
			'consentimentoVersao',
			'documentoId',
			'resultado',
			'scores',
		])
		expect((evento?.dados as { scores?: unknown } | undefined)?.scores).toEqual(SCORES)
		expect(JSON.stringify(evento?.dados)).not.toContain(FOTO.slice(0, 20))
	})

	it('trava o cliente antes da jornada, na ordem dos outros caminhos (revisão do plano, J2)', async () => {
		let soltar = () => {}
		const solto = new Promise<void>(r => {
			soltar = r
		})
		let jornadaTravadaDeFora = false
		let travouCliente = () => {}
		const clienteTravado = new Promise<void>(r => {
			travouCliente = r
		})
		// de fora: o caminho que trava o cliente e depois a jornada (InformarRenda, a revisão, a recusa, a conta)
		const deFora = db.transaction(async tx => {
			await tx.execute(sql`select id from cliente where id = ${CLIENTE_ID} for update`)
			travouCliente()
			await solto
			await tx.execute(sql`set local lock_timeout = '3s'`)
			await tx.execute(sql`select id from jornada where cliente_id = ${CLIENTE_ID} for update`)
			jornadaTravadaDeFora = true
		})
		await clienteTravado
		const decisao = registrar.execute(corpo(), CTX)
		for (let i = 0; i < 100; i++) {
			const { rows } = await db.execute<{ n: number }>(
				sql`select count(*)::int as n from pg_locks where not granted`,
			)
			if ((rows[0]?.n ?? 0) > 0) break
			await Bun.sleep(50)
		}
		soltar()
		await deFora
		expect(jornadaTravadaDeFora).toBe(true)
		expect(await decisao).toEqual({ situacao: 'CONFIRMADO' })
		expect(await estado()).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
	})

	/**
	 * Task 106.5 (C-E4; decisão do consultor de 22/10): o RG novo aguardando reavalia a pré-análise que o cliente já tem
	 * (o R4: o corretor devolveu o RG e a jornada voltou à identidade). A primeira identidade do onboarding não a cria:
	 * ela nasce no envio para a análise (E-4).
	 */
	describe('o RG novo reavalia a pré-análise que já existe (task 106.5)', () => {
		let correspondenteId: string

		beforeEach(async () => {
			correspondenteId = (await criarCorrespondente()).id
		})

		const daPreAnalise = () => db.select().from(preAnalise).where(eq(preAnalise.clienteId, CLIENTE_ID))
		const trocas = async () =>
			(await eventosDe('registrar_identidade')).map(e => (e.dados as { preAnalise?: unknown }).preAnalise)

		it('a primeira identidade, sem pré-análise: o RG fica aguardando e a pré-análise não nasce', async () => {
			expect(await registrar.execute(corpo(), CTX)).toEqual({ situacao: 'CONFIRMADO' })
			expect(await documentosRg()).toHaveLength(1)
			expect(await daPreAnalise()).toHaveLength(0)
			expect(await trocas()).toEqual([undefined])
		})

		it('o R4 com a pré-análise encerrada: o RG novo a reabre com o mesmo correspondente, e a trilha diz quem ganhou o acesso', async () => {
			await db.insert(preAnalise).values({
				clienteId: CLIENTE_ID,
				correspondenteId,
				abertaEm: new Date('2026-10-20T12:00:00Z'),
				encerradaEm: new Date('2026-10-21T12:00:00Z'),
			})
			expect(await registrar.execute(corpo(), CTX)).toEqual({ situacao: 'CONFIRMADO' })
			const [pa] = await daPreAnalise()
			expect(pa?.encerradaEm).toBeNull()
			expect(pa?.correspondenteId).toBe(correspondenteId)
			expect(pa?.reaberturas).toBe(1)
			expect(await trocas()).toEqual([{ correspondenteAntes: null, correspondenteDepois: correspondenteId }])
			// quem ganhou o acesso é avisado e abre o RG novo (E-10), como no envio para a análise
			const [rg] = await documentosRg()
			const avisos = await db
				.select()
				.from(notificacao)
				.where(eq(notificacao.destinatarioId, correspondenteId))
			expect(avisos.map(a => [a.tipo, a.entidadeId])).toEqual([
				['DOCUMENTO_PARA_REVISAR', rg?.id.value as string],
			])
		})

		it('o R4 com a pré-análise aberta: segue aberta com o mesmo, sem troca', async () => {
			await db.insert(preAnalise).values({ clienteId: CLIENTE_ID, correspondenteId })
			await registrar.execute(corpo(), CTX)
			const [pa] = await daPreAnalise()
			expect(pa?.encerradaEm).toBeNull()
			expect(pa?.correspondenteId).toBe(correspondenteId)
			expect(await trocas()).toEqual([
				{ correspondenteAntes: correspondenteId, correspondenteDepois: correspondenteId },
			])
		})

		it('o rosto não confirmado não grava documento e não mexe na pré-análise', async () => {
			await db.insert(preAnalise).values({
				clienteId: CLIENTE_ID,
				correspondenteId,
				abertaEm: new Date('2026-10-20T12:00:00Z'),
				encerradaEm: new Date('2026-10-21T12:00:00Z'),
			})
			await registrar.execute(corpo('ROSTO_NAO_CONFIRMADO'), CTX)
			expect((await daPreAnalise())[0]?.encerradaEm).not.toBeNull()
			expect(await trocas()).toEqual([undefined])
		})
	})
})
