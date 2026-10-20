import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { ListarParaRevisao } from '@documento/usecases'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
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
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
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
		expect(email.enviados.map(e => [e.para, e.assunto])).toEqual([
			['cliente@exemplo.com', 'Sua pré-aprovação saiu'],
		])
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
})
