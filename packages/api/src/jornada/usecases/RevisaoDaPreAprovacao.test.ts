import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { ListarParaRevisao } from '@documento/usecases'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { DESFECHOS_DA_PRE_APROVACAO, type DesfechoDaPreAprovacao } from '@jornada/objects'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, documento, preAnalise } from '@shared/db/drizzle/schema'
import { EmailProvider, MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarEmpreendimento,
	criarNegociacao,
	criarUnidade,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, inArray } from 'drizzle-orm'
import { AvisoDaPreAprovacao } from './AvisoDaPreAprovacao'
import { ConferirDocumentoDaPreAprovacao } from './ConferirDocumentoDaPreAprovacao'
import { DevolverDocumentoDaPreAprovacao } from './DevolverDocumentoDaPreAprovacao'

const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
const outro = { usuario: { id: OUTRO_CORRETOR, email: 'o@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: Papel.GERENTE } }
const correspondente = { usuario: { id: CORRESPONDENTE_ID, email: 'r@dw.com', papel: Papel.CORRESPONDENTE } }

/**
 * A revisão da pré-aprovação do app pelo corretor (task 29, frente 4, R1), com o que o Gabriel decidiu sobre a #297
 * (20/10): o "Aprovar" do corretor só confere. A leva conferida libera a pré-aprovação, e os documentos seguem
 * esperando o correspondente aprovar. O "Devolver" devolve ao cliente, como antes.
 */
describe('a revisão da pré-aprovação pelo corretor', () => {
	let bed: TestBed
	let conferir: ConferirDocumentoDaPreAprovacao
	let devolver: DevolverDocumentoDaPreAprovacao
	let email: MockEmailProvider
	let jornadas: JornadaRepository
	let documentos: DocumentoRepository
	let n = 0

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				DOCUMENTO_REGISTRY,
				LEAD_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INSTANCE_REGISTRY,
				// a revisão reavalia a pré-análise (task 106.5): os repositórios da escolha e dos fatos
				EQUIPE_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				PRE_ANALISE_REGISTRY,
			],
			tables: TABELAS,
		})
		conferir = bed.resolve(ConferirDocumentoDaPreAprovacao)
		devolver = bed.resolve(DevolverDocumentoDaPreAprovacao)
		email = bed.resolve(EmailProvider)
		jornadas = bed.resolve(JornadaRepository)
		documentos = bed.resolve(DocumentoRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		email.enviados.length = 0
		await db.insert(cliente).values({
			id: CLIENTE_ID,
			cpf: '52998224725',
			corretorId: CORRETOR_ID,
			origem: 'APP',
			rendaTipo: 'FORMAL',
			email: 'cliente@exemplo.com',
		})
		await jornadas.save(
			Jornada.restore({
				id: crypto.randomUUID(),
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				documentosEnviados: 2,
			}),
		)
		for (const tipo of [
			TipoDocumento.RG_CPF,
			TipoDocumento.CONTRACHEQUE,
			TipoDocumento.CONTRACHEQUE,
			TipoDocumento.COMPROVANTE_RESIDENCIA,
		]) {
			n++
			const d = Documento.criar({
				clienteId: CLIENTE_ID,
				negociacaoId: null,
				tipo,
				origem: OrigemDocumento.APP,
				nomeArquivo: 'a.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 10,
				anexadoPor: null,
				tentativa: n,
			})
			d.confirmarEnvio()
			await documentos.save(d)
		}
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const daLeva = async () => documentos.findDoCliente(CLIENTE_ID)
	const doTipo = async (tipo: TipoDocumento) => (await daLeva()).find(d => d.tipo === tipo) as Documento
	const estado = async () => (await jornadas.findByClienteId(CLIENTE_ID))?.estado
	const conferirOs = async (lista: Documento[]) => {
		for (const d of lista) await conferir.execute({ id: d.id.value }, corretor)
	}
	const codigo = async (p: Promise<unknown>) => ((await p.catch(e => e)) as BaseError<string>).code

	it('conferir um documento não o aprova, e a jornada não muda enquanto falta conferir', async () => {
		const [primeiro] = await daLeva()
		expect(await conferir.execute({ id: primeiro?.id.value as string }, corretor)).toEqual({
			situacao: SituacaoDocumento.AGUARDANDO_REVISAO,
			conferido: true,
			desfecho: null,
		})
		expect(await estado()).toBe(EstadoJornada.EM_ANALISE)
	})

	it('a leva inteira conferida: CONTA_LIBERADA e o e-mail, com os documentos ainda aguardando o correspondente', async () => {
		await conferirOs(await daLeva())
		expect(await estado()).toBe(EstadoJornada.CONTA_LIBERADA)
		// a primeira conferência dá a pré-análise ao correspondente (dado velho, E-13), e ele é avisado uma vez (E-10)
		expect(email.enviados.map(e => [e.para, e.assunto]).sort()).toEqual(
			[
				['cliente@exemplo.com', 'Sua pré-aprovação saiu'],
				['correspondente@dwimoveisjp.com.br', 'DW Hub · Pré-análise para você'],
			].sort(),
		)
		for (const d of await daLeva()) expect(d.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	/** O que o Gabriel pediu (20/10): depois da pré-aprovação, o correspondente ainda vê o documento para aprovar. */
	it('depois da pré-aprovação, o correspondente da negociação vê os documentos da leva para aprovar', async () => {
		await conferirOs(await daLeva())
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const unidade = await criarUnidade(emp.id, { bloco: 'T1', numero: '101' })
		await criarNegociacao({
			clienteId: CLIENTE_ID,
			unidadeId: unidade.id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
		})
		const fila = await bed
			.resolve<ListarParaRevisao>(ListarParaRevisao)
			.execute({ limite: 50, offset: 0 }, correspondente)
		expect(fila.documentos.map(d => d.id).sort()).toEqual((await daLeva()).map(d => d.id.value).sort())
	})

	it('conferir de novo não muda nada nem dá erro', async () => {
		const [primeiro] = await daLeva()
		await conferir.execute({ id: primeiro?.id.value as string }, corretor)
		expect((await conferir.execute({ id: primeiro?.id.value as string }, corretor)).conferido).toBe(true)
	})

	it('um contracheque devolvido: DOCUMENTOS_PENDENTES com uma vaga a menos, depois de conferir os outros', async () => {
		const contracheque = await doTipo(TipoDocumento.CONTRACHEQUE)
		const r = await devolver.execute({ id: contracheque.id.value, motivo: 'Cortado' }, corretor)
		expect(r).toEqual({ situacao: SituacaoDocumento.DEVOLVIDO, conferido: false, desfecho: null })
		await conferirOs((await daLeva()).filter(d => d.id.value !== contracheque.id.value))
		const j = await jornadas.findByClienteId(CLIENTE_ID)
		expect(j?.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		expect(j?.documentosEnviados).toBe(1)
		expect(email.enviados.at(-1)?.assunto).toBe('Um documento precisa ser reenviado')
	})

	it('o comprovante devolvido não desconta contracheque', async () => {
		const comprovante = await doTipo(TipoDocumento.COMPROVANTE_RESIDENCIA)
		await devolver.execute({ id: comprovante.id.value, motivo: 'Vencido' }, corretor)
		await conferirOs((await daLeva()).filter(d => d.id.value !== comprovante.id.value))
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.documentosEnviados).toBe(2)
	})

	it('o documento de identidade devolvido volta a PODE_CONTINUAR (R4)', async () => {
		const rg = await doTipo(TipoDocumento.RG_CPF)
		await devolver.execute({ id: rg.id.value, motivo: 'Ilegível' }, corretor)
		await conferirOs((await daLeva()).filter(d => d.id.value !== rg.id.value))
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('só o corretor da carteira revisa: o outro não acha, e o Gerente não pode', async () => {
		const [d] = await daLeva()
		expect(await codigo(conferir.execute({ id: d?.id.value as string }, outro))).toBe(
			'DOCUMENTO_NAO_ENCONTRADO',
		)
		expect(await codigo(conferir.execute({ id: d?.id.value as string }, gerente))).toBe('NAO_AUTORIZADO')
	})

	it('fora de EM_ANALISE: PRE_APROVACAO_NAO_ESTA_EM_ANALISE', async () => {
		const lista = await daLeva()
		await conferirOs(lista)
		expect(
			await codigo(devolver.execute({ id: lista[0]?.id.value as string, motivo: 'Tarde' }, corretor)),
		).toBe('PRE_APROVACAO_NAO_ESTA_EM_ANALISE')
	})

	it('o e-mail que falha não desfaz a revisão', async () => {
		const enviar = email.enviar
		email.enviar = async () => {
			throw new Error('Resend fora do ar')
		}
		try {
			await conferirOs(await daLeva())
			expect(await estado()).toBe(EstadoJornada.CONTA_LIBERADA)
		} finally {
			email.enviar = enviar
		}
	})

	/** Task 119 (C-B3, C-B4, D-8): os cinco desfechos saem no layout da DW, com texto, e o botão com o `APP_URL` (padrão do app sem ele). */
	describe('o aviso da pré-aprovação ao cliente (task 119)', () => {
		const FRASE = 'Abra o aplicativo da DW Imóveis para ver o resultado.'
		const enviar = async (desfecho: DesfechoDaPreAprovacao) => {
			const mock = new MockEmailProvider()
			await new AvisoDaPreAprovacao(mock).enviar('cliente@exemplo.com', desfecho)
			return mock.enviados[0]
		}
		const appUrl = process.env.APP_URL
		afterEach(() => {
			if (appUrl === undefined) delete process.env.APP_URL
			else process.env.APP_URL = appUrl
		})

		for (const desfecho of DESFECHOS_DA_PRE_APROVACAO) {
			it(`${desfecho} com APP_URL: layout da DW, texto e o botão "Abrir o app"`, async () => {
				process.env.APP_URL = 'https://app.dwimoveisjp.com.br'
				const envio = await enviar(desfecho)
				expect(envio?.html).toContain('CRECI-PB 2067-J')
				expect(envio?.html).toContain('href="https://app.dwimoveisjp.com.br"')
				expect(envio?.texto).toContain('Abrir o app: https://app.dwimoveisjp.com.br')
			})

			it(`${desfecho} sem APP_URL: o botão abre o endereço padrão do app`, async () => {
				delete process.env.APP_URL
				const envio = await enviar(desfecho)
				expect(envio?.html).toContain('href="https://dw-aprova-app.vercel.app"')
				expect(envio?.texto).toContain('Abrir o app: https://dw-aprova-app.vercel.app')
			})

			it(`${desfecho} com APP_URL sem http(s): sem botão, com texto`, async () => {
				process.env.APP_URL = 'app.dwimoveisjp.com.br'
				const envio = await enviar(desfecho)
				expect(envio?.html).toContain('CRECI-PB 2067-J')
				expect(envio?.html).not.toContain('Abrir o app')
				expect(envio?.texto).toBeTruthy()
				expect(envio?.texto).not.toContain('Abrir o app')
			})
		}

		it('APROVADA e LIBERADA dizem a frase do resultado, com e sem APP_URL', async () => {
			for (const url of ['https://app.dwimoveisjp.com.br', undefined, 'sem-esquema.com']) {
				if (url === undefined) delete process.env.APP_URL
				else process.env.APP_URL = url
				for (const desfecho of ['APROVADA', 'LIBERADA'] as const) {
					const envio = await enviar(desfecho)
					expect(envio?.html).toContain(FRASE)
					expect(envio?.texto).toContain(FRASE)
				}
			}
		})
	})

	/**
	 * Task 106.5 (C-E4, E-4): a pré-análise segue os documentos, não o desfecho. Conferir não é aprovar: o corretor que
	 * confere tudo antes do correspondente libera a conta, e os documentos seguem aguardando o correspondente.
	 */
	describe('a revisão do corretor reavalia a pré-análise do correspondente (task 106.5)', () => {
		const daPreAnalise = async () =>
			(await db.select().from(preAnalise).where(eq(preAnalise.clienteId, CLIENTE_ID)))[0] ?? null
		const abertaCom = (correspondenteId: string) =>
			db.insert(preAnalise).values({ clienteId: CLIENTE_ID, correspondenteId })
		const trocas = async (acao: string) =>
			(await eventosDe(acao)).map(e => (e.dados as { preAnalise?: unknown }).preAnalise)

		it('o corretor confere tudo antes do correspondente: a conta sai e a pré-análise CONTINUA aberta com ele', async () => {
			await abertaCom(CORRESPONDENTE_ID)
			await conferirOs(await daLeva())
			expect(await estado()).toBe(EstadoJornada.CONTA_LIBERADA)
			const pa = await daPreAnalise()
			expect(pa?.encerradaEm).toBeNull()
			expect(pa?.correspondenteId).toBe(CORRESPONDENTE_ID)
			const semTroca = { correspondenteAntes: CORRESPONDENTE_ID, correspondenteDepois: CORRESPONDENTE_ID }
			expect(await trocas('conferir_documento_da_pre_aprovacao')).toEqual([
				semTroca,
				semTroca,
				semTroca,
				semTroca,
			])
		})

		it('o cliente já em análise sem pré-análise (dado velho, E-13): a primeira conferência a cria, com a troca na trilha', async () => {
			const [primeiro] = await daLeva()
			await conferir.execute({ id: primeiro?.id.value as string }, corretor)
			const pa = await daPreAnalise()
			expect(pa?.encerradaEm).toBeNull()
			expect(pa?.correspondenteId).toBe(CORRESPONDENTE_ID)
			expect(await trocas('conferir_documento_da_pre_aprovacao')).toEqual([
				{ correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID },
			])
		})

		it('dado velho conferido antes do deploy: o corretor confere o último, a conta sai e a pré-análise nasce (os documentos aguardam o correspondente)', async () => {
			const [ultimo, ...antes] = await daLeva()
			await db
				.update(documento)
				.set({ conferidoPeloCorretorEm: new Date('2026-10-20T12:00:00Z') })
				.where(
					inArray(
						documento.id,
						antes.map(d => d.id.value),
					),
				)
			await conferir.execute({ id: ultimo?.id.value as string }, corretor)
			expect(await estado()).toBe(EstadoJornada.CONTA_LIBERADA)
			const pa = await daPreAnalise()
			expect(pa?.encerradaEm).toBeNull()
			expect(pa?.correspondenteId).toBe(CORRESPONDENTE_ID)
			expect(await trocas('conferir_documento_da_pre_aprovacao')).toEqual([
				{ correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID },
			])
		})

		it('a devolução que deixa um documento aguardando mantém a pré-análise aberta', async () => {
			await abertaCom(CORRESPONDENTE_ID)
			const rg = await doTipo(TipoDocumento.RG_CPF)
			await devolver.execute({ id: rg.id.value, motivo: 'Ilegível' }, corretor)
			expect((await daPreAnalise())?.encerradaEm).toBeNull()
			expect(await trocas('devolver_documento_da_pre_aprovacao')).toEqual([
				{ correspondenteAntes: CORRESPONDENTE_ID, correspondenteDepois: CORRESPONDENTE_ID },
			])
		})

		it('devolvido o último documento aguardando, a pré-análise encerra e o correspondente perde o acesso', async () => {
			await abertaCom(CORRESPONDENTE_ID)
			for (const d of await daLeva()) await devolver.execute({ id: d.id.value, motivo: 'Refazer' }, corretor)
			const pa = await daPreAnalise()
			expect(pa?.encerradaEm).not.toBeNull()
			expect((await trocas('devolver_documento_da_pre_aprovacao')).at(-1)).toEqual({
				correspondenteAntes: CORRESPONDENTE_ID,
				correspondenteDepois: null,
			})
		})
	})
})
