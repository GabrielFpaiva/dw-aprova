import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { AvisoDaPreAprovacao } from '@jornada/usecases/AvisoDaPreAprovacao'
import { DevolverDocumentoDaPreAprovacao } from '@jornada/usecases/DevolverDocumentoDaPreAprovacao'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { PreAnalise } from '@pre-analise/entities'
import { INSTANCE_REGISTRY } from '@pre-analise/registry'
import { DrizzlePreAnaliseRepository, PreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, notificacao, usuario } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import type { Transaction } from '@shared/types/UnitOfWork'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { AtribuirPreAnalise } from './AtribuirPreAnalise'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/** Espera o banco relatar uma sessão bloqueada por outra (molde `TriarLead.corrida.test.ts`). */
const alguemEsperandoTrava = async (timeoutMs = 5000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(resolve => setTimeout(resolve, 25))
	}
	return false
}

const codigoDe = (erro: unknown) => (erro as { code?: string } | null)?.code

/**
 * C-E19 e E-9: a atribuição do Gerente lê o destino com `for share` antes de travar a pré-análise, e reconfere a
 * pré-análise sob a trava. Duas atribuições: uma vale. A saída do correspondente (`usuario` exclusivo → `pre_analise`)
 * e a reavaliação (`usuario` → `pre_analise`) seguem a mesma ordem: sem deadlock, sem 500.
 */
describe('AtribuirPreAnalise · corrida · Postgres', () => {
	let bed: TestBed
	let preAnalises: PreAnaliseRepository
	let pa: PreAnalise

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		preAnalises = bed.resolve(PreAnaliseRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const cliente = await criarCliente()
		pa = PreAnalise.abrir({ clienteId: cliente.id, correspondenteId: null, agora: new Date() })
		await preAnalises.save(pa)
	})

	afterAll(() => bed.destroy())

	const atribuir = (correspondenteId: string) =>
		tryCatchAsync(() =>
			bed
				.resolve<AtribuirPreAnalise>(AtribuirPreAnalise)
				.execute({ id: pa.id.value, correspondenteId }, gerente),
		)

	// a mesma conta de Gerente nas duas: o que se mede é a corrida das duas transações, não quem é o autor
	it('duas atribuições ao mesmo tempo: uma vale, a outra é PRE_ANALISE_JA_ATRIBUIDA', async () => {
		const outro = await criarCorrespondente()

		const [a, b] = await Promise.all([atribuir(CORRESPONDENTE_ID), atribuir(outro.id)])

		const resultados = [a, b]
		expect(resultados.filter(r => r.error === null)).toHaveLength(1)
		expect(resultados.filter(r => codigoDe(r.error) === 'PRE_ANALISE_JA_ATRIBUIDA')).toHaveLength(1)
		const vencedor = a.error === null ? CORRESPONDENTE_ID : outro.id
		expect((await preAnalises.findDoCliente(pa.clienteId.value))?.correspondenteId).toBe(vencedor)
		const eventos = await eventosDe('atribuir_pre_analise')
		expect(eventos).toHaveLength(1)
		expect(eventos[0]?.dados).toMatchObject({ preAnalise: { correspondenteDepois: vencedor } })
	})

	it('a atribuição que começa no meio da saída do destino espera, e depois é CORRESPONDENTE_INVALIDO', async () => {
		const usuarios = bed.resolve<UsuarioRepository>(UsuarioRepository)

		let atribuicao: Promise<{ error: unknown }> = Promise.resolve({ error: null })
		const saida = tryCatchAsync(() =>
			db.transaction(async tx => {
				// a ordem da `DesativarUsuario`: trava quem sai, e só depois tira as pré-análises dele
				await usuarios.findByIdTravado(CORRESPONDENTE_ID, tx)
				atribuicao = atribuir(CORRESPONDENTE_ID)
				expect(await alguemEsperandoTrava()).toBe(true)
				await preAnalises.orfanarAbertasDe(CORRESPONDENTE_ID, tx)
				await tx.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			}),
		)

		expect((await saida).error).toBeNull()
		expect(codigoDe((await atribuicao).error)).toBe('CORRESPONDENTE_INVALIDO')
		const lida = await preAnalises.findDoCliente(pa.clienteId.value)
		expect(lida?.correspondenteId).toBeNull()
		expect(lida?.aberta).toBe(true)
		expect(await eventosDe('atribuir_pre_analise')).toHaveLength(0)
	})

	it('a atribuição que chega com a reavaliação segurando a pré-análise espera, e reconfere: PRE_ANALISE_JA_ATRIBUIDA', async () => {
		const usuarios = bed.resolve<UsuarioRepository>(UsuarioRepository)
		const outro = await criarCorrespondente()

		let atribuicao: Promise<{ error: unknown }> = Promise.resolve({ error: null })
		const reavaliacao = tryCatchAsync(() =>
			db.transaction(async tx => {
				// a ordem da `reavaliarPreAnalise` que dá dono à órfã: o escolhido com `for share`, depois a pré-análise
				await usuarios.findByIdCompartilhado(outro.id, tx)
				const travada = await preAnalises.findByIdForUpdate(pa.id.value, tx)
				atribuicao = atribuir(CORRESPONDENTE_ID)
				expect(await alguemEsperandoTrava()).toBe(true)
				travada?.atribuir(outro.id)
				if (travada) await preAnalises.save(travada, tx)
			}),
		)

		expect((await reavaliacao).error).toBeNull()
		expect(codigoDe((await atribuicao).error)).toBe('PRE_ANALISE_JA_ATRIBUIDA')
		expect((await preAnalises.findDoCliente(pa.clienteId.value))?.correspondenteId).toBe(outro.id)
		expect(await eventosDe('atribuir_pre_analise')).toHaveLength(0)
	})
})

/** Roda `noMeio` inteiro, numa transação própria, logo depois da primeira leitura da pré-análise na reavaliação. */
class PortaDepoisDaLeitura extends DrizzlePreAnaliseRepository {
	constructor(private readonly noMeio: () => Promise<unknown>) {
		super()
	}
	private passou = false
	override async findDoCliente(clienteId: string, tx?: Transaction) {
		const lida = await super.findDoCliente(clienteId, tx)
		if (!this.passou) {
			this.passou = true
			await this.noMeio()
		}
		return lida
	}
}

/** Segura a trava da pré-análise que a reavaliação tomou até `enquantoTrava` voltar. */
class PortaComATrava extends DrizzlePreAnaliseRepository {
	constructor(private readonly enquantoTrava: () => Promise<unknown>) {
		super()
	}
	override async findDoClienteForUpdate(clienteId: string, tx: Transaction) {
		const travada = await super.findDoClienteForUpdate(clienteId, tx)
		await this.enquantoTrava()
		return travada
	}
}

/**
 * A atribuição do Gerente × a reavaliação da E-9 (emenda de 22/10: ela trava a `pre_analise` sempre e decide sob a
 * trava). O corretor devolve o último documento do onboarding aguardando, enquanto o Gerente atribui a órfã. Nas duas
 * ordens o fim é coerente: nunca uma pré-análise aberta com dono e nada aguardando.
 */
describe('AtribuirPreAnalise × reavaliação do último documento · corrida · Postgres', () => {
	let bed: TestBed
	let preAnalises: PreAnaliseRepository
	let documentoId: string
	const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				DOCUMENTO_REGISTRY,
				LEAD_REGISTRY,
				NEGOCIACAO_REGISTRY,
				JORNADA_REGISTRY,
				EQUIPE_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				INSTANCE_REGISTRY,
			],
			tables: TABELAS,
		})
		preAnalises = bed.resolve(PreAnaliseRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		await db.insert(cliente).values({
			id: CLIENTE_ID,
			cpf: '52998224725',
			nome: 'Thiago Souza',
			corretorId: CORRETOR_ID,
			origem: 'APP',
			rendaTipo: 'FORMAL',
			email: 'cliente@exemplo.com',
		})
		await bed.resolve<JornadaRepository>(JornadaRepository).save(
			Jornada.restore({
				id: crypto.randomUUID(),
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				documentosEnviados: 1,
			}),
		)
		const d = Documento.criar({
			clienteId: CLIENTE_ID,
			negociacaoId: null,
			tipo: TipoDocumento.RG_CPF,
			origem: OrigemDocumento.APP,
			nomeArquivo: 'a.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 10,
			anexadoPor: null,
			tentativa: 1,
		})
		d.confirmarEnvio()
		await bed.resolve<DocumentoRepository>(DocumentoRepository).save(d)
		documentoId = d.id.value
		await preAnalises.save(
			PreAnalise.abrir({ clienteId: CLIENTE_ID, correspondenteId: null, agora: new Date() }),
		)
	})

	afterAll(() => bed.destroy())

	const pa = async () => (await preAnalises.findDoCliente(CLIENTE_ID)) as PreAnalise

	const atribuir = async () =>
		tryCatchAsync(async () =>
			bed
				.resolve<AtribuirPreAnalise>(AtribuirPreAnalise)
				.execute({ id: (await pa()).id.value, correspondenteId: CORRESPONDENTE_ID }, gerente),
		)

	const devolverOUltimo = (comPorta: DrizzlePreAnaliseRepository) =>
		tryCatchAsync(() =>
			new DevolverDocumentoDaPreAprovacao(
				bed.resolve<DocumentoRepository>(DocumentoRepository),
				bed.resolve<ClienteRepository>(ClienteRepository),
				bed.resolve<JornadaRepository>(JornadaRepository),
				bed.resolve<AvisoDaPreAprovacao>(AvisoDaPreAprovacao),
				bed.resolve<NegociacaoRepository>(NegociacaoRepository),
				bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository),
				comPorta,
				bed.resolve<UsuarioRepository>(UsuarioRepository),
				bed.resolve<ProcessosDoCorrespondente>(ProcessosDoCorrespondente),
			).execute({ id: documentoId, motivo: 'Documento ilegível' }, corretor),
		)

	const nadaAguardando = async () =>
		(await bed.resolve<DocumentoRepository>(DocumentoRepository).findDoCliente(CLIENTE_ID)).every(
			d => d.situacao !== SituacaoDocumento.AGUARDANDO_REVISAO,
		)

	it('a atribuição commita entre a leitura e a trava da reavaliação: vale, e a reavaliação encerra sob a trava', async () => {
		let atribuicao: { error: unknown } = { error: 'não rodou' }
		const devolucao = await devolverOUltimo(
			new PortaDepoisDaLeitura(async () => {
				atribuicao = await atribuir()
			}),
		)

		expect(devolucao.error).toBeNull()
		expect(atribuicao.error).toBeNull()
		// a atribuição deixou a trilha dela, e a devolução diz que o escolhido perdeu o acesso
		expect((await eventosDe('atribuir_pre_analise')).map(e => e.dados.preAnalise)).toEqual([
			{ correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID },
		])
		expect((await eventosDe('devolver_documento_da_pre_aprovacao')).map(e => e.dados.preAnalise)).toEqual([
			{ correspondenteAntes: CORRESPONDENTE_ID, correspondenteDepois: null },
		])
		const fim = await pa()
		expect(fim.aberta).toBe(false)
		expect(fim.correspondenteId).toBe(CORRESPONDENTE_ID)
		expect(await nadaAguardando()).toBe(true)
		// o aviso ao escolhido saiu na atribuição, quando o documento ainda aguardava (a devolução não tinha commitado)
		const avisos = await db
			.select()
			.from(notificacao)
			.where(eq(notificacao.destinatarioId, CORRESPONDENTE_ID))
		expect(avisos.map(a => [a.tipo, a.entidadeId])).toEqual([['DOCUMENTO_PARA_REVISAR', documentoId]])
	})

	it('a atribuição chega com a reavaliação segurando a trava: espera, e é PRE_ANALISE_ENCERRADA', async () => {
		let atribuicao: Promise<{ error: unknown }> = Promise.resolve({ error: 'não rodou' })
		const devolucao = await devolverOUltimo(
			new PortaComATrava(async () => {
				atribuicao = atribuir()
				expect(await alguemEsperandoTrava()).toBe(true)
			}),
		)

		expect(devolucao.error).toBeNull()
		expect(codigoDe((await atribuicao).error)).toBe('PRE_ANALISE_ENCERRADA')
		expect(await eventosDe('atribuir_pre_analise')).toHaveLength(0)
		expect((await eventosDe('devolver_documento_da_pre_aprovacao')).map(e => e.dados.preAnalise)).toEqual([
			{ correspondenteAntes: null, correspondenteDepois: null },
		])
		const fim = await pa()
		expect(fim.aberta).toBe(false)
		expect(fim.correspondenteId).toBeNull()
		expect(await nadaAguardando()).toBe(true)
		expect(
			await db.select().from(notificacao).where(eq(notificacao.destinatarioId, CORRESPONDENTE_ID)),
		).toEqual([])
	})
})
