import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { deflateSync } from 'node:zlib'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { INSTANCE_REGISTRY } from '@identidade/registry'
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { db } from '@shared/db/drizzle'
import { preAnalise, regraOperacional } from '@shared/db/drizzle/schema'
import { DOCUMENTO_DE_TESTE, type MockProvaDeVidaProvider, ProvaDeVidaProvider } from '@shared/provaDeVida'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage, type StorageErrors } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, criarCorrespondente, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { AbrirSessaoDeIdentidade } from './AbrirSessaoDeIdentidade'
import { AplicarDecisaoDaIdentidade } from './AplicarDecisaoDaIdentidade'
import { ConsultarSessaoDeIdentidade } from './ConsultarSessaoDeIdentidade'

const CTX = { clienteId: CLIENTE_ID }

/** Um PNG de ruído de `lado` × `lado`: não comprime, então o PDF fica do tamanho dele (J6, limite do arquivo). */
function pngDeRuido(lado: number): Uint8Array {
	const pedaco = (tipo: string, dados: Uint8Array) => {
		const corpo = new Uint8Array([...new TextEncoder().encode(tipo), ...dados])
		const n = new DataView(new ArrayBuffer(4))
		n.setUint32(0, dados.length)
		const crc = new DataView(new ArrayBuffer(4))
		crc.setUint32(0, Bun.hash.crc32(corpo))
		return [...new Uint8Array(n.buffer), ...corpo, ...new Uint8Array(crc.buffer)]
	}
	const ihdr = new DataView(new ArrayBuffer(13))
	ihdr.setUint32(0, lado)
	ihdr.setUint32(4, lado)
	ihdr.setUint8(8, 8) // 8 bits
	ihdr.setUint8(9, 2) // RGB
	const linhas = new Uint8Array(lado * (1 + lado * 3))
	crypto.getRandomValues(linhas.subarray(0, Math.min(linhas.length, 65536)))
	for (let i = 65536; i < linhas.length; i += 65536) crypto.getRandomValues(linhas.subarray(i, i + 65536))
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

describe('a decisão da Didit na jornada', () => {
	let bed: TestBed
	let abrir: AbrirSessaoDeIdentidade
	let aplicar: AplicarDecisaoDaIdentidade
	let consultar: ConsultarSessaoDeIdentidade
	let didit: MockProvaDeVidaProvider
	let storage: MockDocumentoStorage
	let sessoes: SessaoDeIdentidadeRepository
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
		abrir = bed.resolve(AbrirSessaoDeIdentidade)
		aplicar = bed.resolve(AplicarDecisaoDaIdentidade)
		consultar = bed.resolve(ConsultarSessaoDeIdentidade)
		didit = bed.resolve(ProvaDeVidaProvider)
		storage = bed.resolve(DocumentoStorage)
		sessoes = bed.resolve(SessaoDeIdentidadeRepository)
		jornadas = bed.resolve(JornadaRepository)
		documentos = bed.resolve(DocumentoRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		didit.configurado = true
		didit.cenario = 'APROVADA'
		didit.falharAoApagar = false
		didit.apagadas.length = 0
		didit.falharAoApagarUsuario = false
		didit.usuariosApagados.length = 0
		didit.imagens = { frente: DOCUMENTO_DE_TESTE, verso: null }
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

	const abrirSessao = async () => {
		const { url } = await abrir.execute({ consentimento: { versao: TERMOS_VIGENTES } }, CTX)
		return url.slice('mock:'.length)
	}
	const estado = async () => (await jornadas.findByClienteId(CLIENTE_ID))?.estado
	const documentosRg = async () =>
		(await documentos.findDoCliente(CLIENTE_ID)).filter(d => d.tipo === TipoDocumento.RG_CPF)
	const decisaoFinal = async (sessao: string) => {
		const decisao = await didit.decisao(sessao)
		if (!decisao.final) throw new Error('o Mock devia decidir')
		const { final: _, ...final } = decisao
		return final
	}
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

	it('aprovada: IDENTIDADE_CONFIRMADA, um RG_CPF em PDF do app aguardando revisão, e a sessão apagada na Didit', async () => {
		const sessao = await abrirSessao()
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
		expect(await estado()).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		const [rg] = await documentosRg()
		expect(rg?.origem).toBe(OrigemDocumento.APP)
		expect(rg?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
		expect(rg?.contentType).toBe('application/pdf')
		expect(rg?.negociacaoId).toBeNull()
		const arquivo = storage.enviados.get(rg?.chave as string)
		expect(new TextDecoder().decode(arquivo?.bytes.slice(0, 4))).toBe('%PDF')
		expect(didit.apagadas).toEqual([sessao])
		expect((await sessoes.findBySessaoDidit(sessao))?.pendenteDeApagar).toBe(false)
	})

	it('rosto recusado: FACE_FALHOU, sem documento, e apagada na Didit', async () => {
		await abrirSessao()
		didit.cenario = 'ROSTO_RECUSADO'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'ROSTO_NAO_CONFIRMADO' })
		expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
		expect(await documentosRg()).toHaveLength(0)
		expect(didit.apagadas).toHaveLength(1)
	})

	it('expirada: a jornada não muda e a sessão fica decidida', async () => {
		const sessao = await abrirSessao()
		didit.cenario = 'EXPIRADA'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'EXPIRADA' })
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
		expect((await sessoes.findBySessaoDidit(sessao))?.decidida).toBe(true)
	})

	it('em andamento: AGUARDANDO, e a segunda consulta em menos de 5 s não vai à Didit', async () => {
		await abrirSessao()
		didit.cenario = 'EM_ANDAMENTO'
		didit.consultas = 0
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' })
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' })
		expect(didit.consultas).toBe(1)
	})

	it('a Didit fora do ar responde AGUARDANDO, sem erro para o app', async () => {
		await abrirSessao()
		didit.cenario = 'INDISPONIVEL'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' })
	})

	it('o webhook e a consulta juntos aplicam uma vez só (Review Focus 1)', async () => {
		const sessao = await abrirSessao()
		const final = await decisaoFinal(sessao)
		const [a, b] = await Promise.all([
			aplicar.execute({ sessaoDidit: sessao, decisao: final }, {}),
			aplicar.execute({ sessaoDidit: sessao, decisao: final }, {}),
		])
		expect([a.situacao, b.situacao]).toEqual(['CONFIRMADO', 'CONFIRMADO'])
		expect(await documentosRg()).toHaveLength(1)
		expect(storage.enviados.size).toBe(1)
		const eventos = await eventosDe('aplicar_decisao_da_identidade')
		expect(eventos.map(e => (e.dados as { repetida: boolean }).repetida).sort()).toEqual([false, true])
	})

	it('aprovada, mas a imagem não baixa: nada muda, e a próxima consulta aplica (Review Focus 2)', async () => {
		await abrirSessao()
		didit.cenario = 'IMAGEM_FALHA'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' })
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
		didit.cenario = 'APROVADA'
		setSystemTime(new Date(Date.now() + 6000))
		try {
			expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
		} finally {
			setSystemTime()
		}
	})

	it('aprovada sem a frente do documento: DOCUMENTO_NAO_CONFIRMADO e FACE_FALHOU (P8, Review Focus 3)', async () => {
		await abrirSessao()
		didit.cenario = 'SEM_IMAGEM'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'DOCUMENTO_NAO_CONFIRMADO' })
		expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
		expect(await documentosRg()).toHaveLength(0)
	})

	/** Teste da #300: a imagem acima do teto daria o mesmo erro para sempre, e o cliente ficaria preso na 04E. */
	it('aprovada com a imagem acima do teto da Didit: DOCUMENTO_NAO_CONFIRMADO e FACE_FALHOU (J6 estreitado)', async () => {
		await abrirSessao()
		didit.cenario = 'IMAGEM_GRANDE'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'DOCUMENTO_NAO_CONFIRMADO' })
		expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
		expect(await documentosRg()).toHaveLength(0)
	})

	describe('o storage que falha ao guardar o documento (revisão do plano, J6)', () => {
		it('falha que passa sozinha (rede): AGUARDANDO, nada muda, e a próxima consulta aplica', async () => {
			await abrirSessao()
			storage.falharAoEnviar = new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
				causa: 'fetch failed',
			})
			const log = await comLog(async () =>
				expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' }),
			)
			expect(log).toContain('FALHA_NO_ARMAZENAMENTO')
			expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
			storage.falharAoEnviar = null
			setSystemTime(new Date(Date.now() + 6000))
			try {
				expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
			} finally {
				setSystemTime()
			}
		})

		it('recusa permanente (o limite do bucket): DOCUMENTO_NAO_CONFIRMADO, FACE_FALHOU, log com o motivo, e apagada na Didit', async () => {
			const sessao = await abrirSessao()
			storage.falharAoEnviar = new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', {
				status: 413,
				message: 'The object exceeded the maximum allowed size',
			})
			const log = await comLog(async () =>
				expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'DOCUMENTO_NAO_CONFIRMADO' }),
			)
			expect(log).toContain('413')
			expect(log).not.toContain(`mock:${sessao}`)
			expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
			expect(await documentosRg()).toHaveLength(0)
			expect(didit.apagadas).toEqual([sessao])
			// a consulta seguinte lê a sessão decidida, sem ir à Didit nem ao storage
			expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'DOCUMENTO_NAO_CONFIRMADO' })
		})

		it('o PDF acima do limite vigente nem vai ao storage: DOCUMENTO_NAO_CONFIRMADO', async () => {
			await db.insert(regraOperacional).values({ tamanhoMaximoMb: 1 })
			await abrirSessao()
			didit.imagens = { frente: pngDeRuido(700), verso: null }
			const log = await comLog(async () =>
				expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'DOCUMENTO_NAO_CONFIRMADO' }),
			)
			expect(log).toContain('limite')
			expect(storage.enviados.size).toBe(0)
			expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
		})

		/**
		 * J6 estreitado na revisão da #292: a configuração do storage é da DW, não do documento do cliente. A decisão
		 * fica AGUARDANDO, com alarme no log, e a sessão boa segue na Didit até a configuração voltar.
		 */
		it('a configuração do storage (credencial, bucket): AGUARDANDO, ALERTA no log, e a sessão segue na Didit', async () => {
			for (const falha of [
				new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { status: 403, message: 'Forbidden' }),
				new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { status: 401 }),
				new BaseError<StorageErrors>('ARQUIVO_NAO_ENCONTRADO', { path: 'documento/x' }),
			]) {
				await bed.reset()
				await semearCliente()
				const j = Jornada.create({ clienteId: CLIENTE_ID })
				j.liberadaSemConsulta()
				await jornadas.save(j)
				didit.apagadas.length = 0
				const sessao = await abrirSessao()
				storage.falharAoEnviar = falha
				const log = await comLog(async () =>
					expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' }),
				)
				expect(log).toContain('ALERTA')
				expect(log).toContain(falha.code)
				expect(log).not.toContain('documento/')
				expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
				expect((await sessoes.findBySessaoDidit(sessao))?.decidida).toBe(false)
				expect(didit.apagadas).toEqual([])
				// a configuração corrigida: a próxima consulta aplica a verificação que esperava
				storage.falharAoEnviar = null
				setSystemTime(new Date(Date.now() + 6000))
				try {
					expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
				} finally {
					setSystemTime()
				}
			}
		})
	})

	describe('o arquivo que não virou documento não fica no bucket (revisão da #292)', () => {
		it('a transação que falha depois do upload apaga o arquivo e não muda nada', async () => {
			const sessao = await abrirSessao()
			const final = await decisaoFinal(sessao)
			const salvar = sessoes.save.bind(sessoes)
			sessoes.save = async () => {
				throw new Error('o banco caiu no meio')
			}
			try {
				const erro = await aplicar.execute({ sessaoDidit: sessao, decisao: final }, {}).catch(e => e)
				expect((erro as Error).message).toBe('o banco caiu no meio')
			} finally {
				sessoes.save = salvar
			}
			expect(storage.enviados.size).toBe(0)
			expect(await documentosRg()).toHaveLength(0)
			expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
		})

		it('o remove que falha vai ao log com a chave, para limpar à mão', async () => {
			const sessao = await abrirSessao()
			const final = await decisaoFinal(sessao)
			const salvar = sessoes.save.bind(sessoes)
			const remover = storage.remove.bind(storage)
			sessoes.save = async () => {
				throw new Error('o banco caiu no meio')
			}
			storage.remove = async () => {
				throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { status: 503 })
			}
			let log = ''
			try {
				log = await comLog(() => aplicar.execute({ sessaoDidit: sessao, decisao: final }, {}).catch(() => {}))
			} finally {
				sessoes.save = salvar
				storage.remove = remover
			}
			const [chave] = [...storage.enviados.keys()]
			expect(chave).toStartWith('documento/')
			expect(log).toContain(chave as string)
			expect(log).toContain('apagar à mão')
		})
	})

	describe('o autor da decisão na auditoria (revisão da #292)', () => {
		it('pela consulta do app, o cliente', async () => {
			await abrirSessao()
			await consultar.execute({}, CTX)
			const eventos = await eventosDe('aplicar_decisao_da_identidade')
			expect(eventos.map(e => [e.autorTipo, e.autorId])).toEqual([['CLIENTE', CLIENTE_ID]])
		})

		it('pelo aviso da Didit (sem cliente no contexto), o sistema, também na repetição', async () => {
			const sessao = await abrirSessao()
			const final = await decisaoFinal(sessao)
			await aplicar.execute({ sessaoDidit: sessao, decisao: final }, {})
			await aplicar.execute({ sessaoDidit: sessao, decisao: final }, {})
			const eventos = await eventosDe('aplicar_decisao_da_identidade')
			expect(eventos.map(e => [e.autorTipo, e.autorId])).toEqual([
				['SISTEMA', null],
				['SISTEMA', null],
			])
		})
	})

	it('a decisão trava o cliente antes da jornada, na ordem dos outros caminhos (revisão do plano, J2)', async () => {
		const sessao = await abrirSessao()
		const final = await decisaoFinal(sessao)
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
		const decisao = aplicar.execute({ sessaoDidit: sessao, decisao: final }, {})
		// espera a decisão parar numa trava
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

	/** Revisor da #300: depois da decisão, o User do `vendor_data` também sai da Didit (os termos dizem "apaga tudo"). */
	it('a decisão apaga na Didit a sessão e o User do cliente', async () => {
		const sessao = await abrirSessao()
		await consultar.execute({}, CTX)
		expect(didit.apagadas).toEqual([sessao])
		expect(didit.usuariosApagados).toEqual([CLIENTE_ID])
		expect((await sessoes.findBySessaoDidit(sessao))?.pendenteDeApagar).toBe(false)
	})

	it('o User que não sai da Didit deixa a sessão pendente para a rotina', async () => {
		const sessao = await abrirSessao()
		didit.falharAoApagarUsuario = true
		await consultar.execute({}, CTX)
		expect((await sessoes.findBySessaoDidit(sessao))?.pendenteDeApagar).toBe(true)
	})

	it('a exclusão que falha deixa a sessão pendente para a rotina', async () => {
		const sessao = await abrirSessao()
		didit.falharAoApagar = true
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
		expect((await sessoes.findBySessaoDidit(sessao))?.pendenteDeApagar).toBe(true)
	})

	it('a jornada que já não espera a identidade grava a decisão e não sobe documento', async () => {
		const sessao = await abrirSessao()
		const j = (await jornadas.findByClienteId(CLIENTE_ID)) as Jornada
		j.identidadeDecidida(true)
		await jornadas.save(j)
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
		expect(await documentosRg()).toHaveLength(0)
		expect(storage.enviados.size).toBe(0)
		expect((await sessoes.findBySessaoDidit(sessao))?.decidida).toBe(true)
	})

	it('sem sessão: SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA', async () => {
		const erro = (await consultar.execute({}, CTX).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA')
	})

	it('o log da Didit fora do ar não leva o link da sessão nem o CPF', async () => {
		const sessao = await abrirSessao()
		didit.cenario = 'IMAGEM_FALHA'
		const log = await comLog(() => consultar.execute({}, CTX))
		expect(log.length).toBeGreaterThan(0)
		expect(log).not.toContain(`mock:${sessao}`)
		expect(log).not.toContain('52998224725')
	})

	it('a auditoria da decisão não leva imagem, link nem CPF', async () => {
		await abrirSessao()
		await consultar.execute({}, CTX)
		const [evento] = await eventosDe('aplicar_decisao_da_identidade')
		expect(Object.keys(evento?.dados as object).sort()).toEqual(['documentoId', 'repetida', 'resultado'])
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
			(await eventosDe('aplicar_decisao_da_identidade')).map(
				e => (e.dados as { preAnalise?: unknown }).preAnalise,
			)

		it('a primeira identidade, sem pré-análise: o RG fica aguardando e a pré-análise não nasce', async () => {
			await abrirSessao()
			expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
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
			await abrirSessao()
			expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
			const [pa] = await daPreAnalise()
			expect(pa?.encerradaEm).toBeNull()
			expect(pa?.correspondenteId).toBe(correspondenteId)
			expect(pa?.reaberturas).toBe(1)
			expect(await trocas()).toEqual([{ correspondenteAntes: null, correspondenteDepois: correspondenteId }])
		})

		it('o R4 com a pré-análise aberta: segue aberta com o mesmo, sem troca', async () => {
			await db.insert(preAnalise).values({ clienteId: CLIENTE_ID, correspondenteId })
			await abrirSessao()
			await consultar.execute({}, CTX)
			const [pa] = await daPreAnalise()
			expect(pa?.encerradaEm).toBeNull()
			expect(pa?.correspondenteId).toBe(correspondenteId)
			expect(await trocas()).toEqual([
				{ correspondenteAntes: correspondenteId, correspondenteDepois: correspondenteId },
			])
		})

		it('o rosto recusado não grava documento e não mexe na pré-análise', async () => {
			await db.insert(preAnalise).values({
				clienteId: CLIENTE_ID,
				correspondenteId,
				abertaEm: new Date('2026-10-20T12:00:00Z'),
				encerradaEm: new Date('2026-10-21T12:00:00Z'),
			})
			await abrirSessao()
			didit.cenario = 'ROSTO_RECUSADO'
			await consultar.execute({}, CTX)
			expect((await daPreAnalise())[0]?.encerradaEm).not.toBeNull()
			expect(await trocas()).toEqual([undefined])
		})
	})
})
