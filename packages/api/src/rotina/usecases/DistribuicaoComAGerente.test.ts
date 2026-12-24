import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CONDUCAO_REGISTRY } from '@conducao/registry'
import { ForcarEtapa } from '@conducao/usecases'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { INSTANCE_REGISTRY as FINANCEIRO_REGISTRY } from '@financeiro/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { INSTANCE_REGISTRY as FOLLOWUP_REGISTRY } from '@followup/registry'
import { INSTANCE_REGISTRY as HUB_REGISTRY } from '@hub/registry'
import { LeadsDoGerente } from '@hub/usecases'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { ACOES_DA_DISTRIBUICAO_NO_LEAD } from '@lead/objects'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import {
	AceitarLead,
	DefinirPausaNaDistribuicao,
	EnviarLead,
	RecusarLead,
	RegistrarContato,
	VincularLeadAoCliente,
} from '@lead/usecases'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as ROTINA_REGISTRY } from '@rotina/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import {
	cliente as clienteTable,
	distribuicaoDeLeads,
	distribuicaoDoLead,
	envioDeLead,
	eventoAuditoria,
	notificacao,
} from '@shared/db/drizzle/schema'
import { definirDespacho } from '@shared/notificacao/despacho'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarEmpreendimento,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { asc, eq, sql } from 'drizzle-orm'
import { RodarDistribuicao } from './RodarDistribuicao'

/**
 * A junção da distribuição automática (#439) com as etapas da gerente (#441): o que nenhuma das duas branches podia
 * testar sozinha. O "Avançar para…"/"Voltar para…" (`forcar_etapa`) conta como contato, tira o lead da distribuição,
 * a marca "por fora" passa pelos eventos da distribuição, e o aviso da gerente não duplica o aviso próprio.
 */

const em = (texto: string) => new Date(`${texto}-03:00`)
const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
const corretor = (id: string): AuthenticatedUser => ({ id, email: `${id}@dw.com`, papel: Papel.CORRETOR })
const como = (u: AuthenticatedUser): ExecutionContext => ({ usuario: u })
const SISTEMA: ExecutionContext = { sistema: true }

const enviosDo = (leadId: string) =>
	db.select().from(envioDeLead).where(eq(envioDeLead.leadId, leadId)).orderBy(asc(envioDeLead.ordem))
const passagemDo = async (leadId: string) =>
	(await db.select().from(distribuicaoDoLead).where(eq(distribuicaoDoLead.leadId, leadId)))[0]
const avisosDe = (destinatarioId: string) =>
	db.select().from(notificacao).where(eq(notificacao.destinatarioId, destinatarioId))
/** Os tipos dos avisos que chegaram depois de `antes` (os ids já vistos). */
const novosDe = async (destinatarioId: string, antes: ReadonlySet<string>) =>
	(await avisosDe(destinatarioId)).filter(n => !antes.has(n.id)).map(n => n.tipo)
const vistos = async (destinatarioId: string) => new Set((await avisosDe(destinatarioId)).map(n => n.id))

describe('distribuição automática × etapas da gerente (junção da #439 com a #441)', () => {
	let testBed: TestBed
	let rodar: RodarDistribuicao
	let terceiro: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				LEAD_REGISTRY,
				ROTINA_REGISTRY,
				CONDUCAO_REGISTRY,
				HUB_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				VISITA_REGISTRY,
				TITULAR_REGISTRY,
				DOCUMENTO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				FINANCEIRO_REGISTRY,
				FOLLOWUP_REGISTRY,
			],
			tables: TABELAS,
		})
		rodar = testBed.resolve(RodarDistribuicao)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		terceiro = (await criarCorrespondente({ papel: Papel.CORRETOR, nome: 'Ana Terceira' })).id
		setSystemTime(em('2026-12-10T09:00:00'))
		await db.insert(distribuicaoDeLeads).values({ id: 1, ligada: true, ligadaEm: new Date() })
		// só o corretor de teste recebe
		await testBed
			.resolve<DefinirPausaNaDistribuicao>(DefinirPausaNaDistribuicao)
			.execute({ ids: [OUTRO_CORRETOR, terceiro], opcao: 'ATE_AMANHA' }, como(gerente))
		setSystemTime(em('2026-12-10T10:00:00'))
	})

	afterEach(() => {
		setSystemTime()
		definirDespacho(null)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const aos = (texto: string) => setSystemTime(em(texto))
	const passar = () => rodar.execute({}, SISTEMA)
	const forcar = (corpo: {
		entidade: 'lead' | 'negociacao'
		id: string
		de: string
		para: string
		direcao: string
	}) =>
		testBed
			.resolve<ForcarEtapa>(ForcarEtapa)
			.execute({ ...corpo, motivo: 'feito por fora' } as never, como(gerente))
	const aceitar = (envioId: string, corretorId = CORRETOR_ID) =>
		testBed.resolve<AceitarLead>(AceitarLead).execute({ id: envioId }, como(corretor(corretorId)))
	/** O lead da captura (ou com cliente) que a distribuição mandou ao corretor e ele aceitou às 10h. */
	const aceitoAs10 = async (clienteId?: string) => {
		const lead = clienteId
			? await criarLead({ clienteId, createdAt: new Date() })
			: await criarLeadDaCaptura({ createdAt: new Date() })
		await passar()
		const [envio] = await enviosDo(lead.id)
		await aceitar(envio!.id)
		await passar()
		return lead
	}
	const porForaNaA02 = async (leadId: string) =>
		(await testBed.resolve<LeadsDoGerente>(LeadsDoGerente).execute({}, como(gerente))).leads.find(
			l => l.id === leadId,
		)?.porFora

	describe('1 · o forcar_etapa real da gerente conta como contato', () => {
		it('no lead: nem o corretor nem a gerente são cobrados', async () => {
			const lead = await aceitoAs10()
			aos('2026-12-10T10:30:00')
			await forcar({
				entidade: 'lead',
				id: lead.id,
				de: 'NOVO',
				para: 'CONTATO_REALIZADO',
				direcao: 'AVANCAR',
			})

			aos('2026-12-10T14:00:00')
			expect(await passar()).toMatchObject({ cobrados: 0, gerenteAvisada: 0 })
			expect((await passagemDo(lead.id))?.cobrancaEncerradaEm).not.toBeNull()
		})

		it('na negociação do cliente do lead: idem; sem o forçar, a cobrança sai', async () => {
			const emp = await criarEmpreendimento()
			const unidade = await criarUnidade(emp.id)
			const comForcar = await criarCliente({ cpf: '52998224725' })
			const semForcar = await criarCliente({ cpf: '11144477735' })
			const lead = await aceitoAs10(comForcar.id)
			const controle = await aceitoAs10(semForcar.id)
			const negociacao = await criarNegociacao({
				clienteId: comForcar.id,
				unidadeId: unidade.id,
				corretorId: CORRETOR_ID,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			})
			aos('2026-12-10T10:30:00')
			await forcar({
				entidade: 'negociacao',
				id: negociacao.id,
				de: 'FINANCIAMENTO_EM_ANDAMENTO',
				para: 'INICIADA',
				direcao: 'VOLTAR',
			})

			aos('2026-12-10T11:00:00')
			expect(await passar()).toMatchObject({ cobrados: 1 })
			expect((await passagemDo(lead.id))?.cobrancaEncerradaEm).not.toBeNull()
			expect((await passagemDo(controle.id))?.cobradoEm).not.toBeNull()
		})
	})

	describe('2 · o lead que a gerente move sai da distribuição', () => {
		it('o envio pendente acaba, o corretor não aceita depois, e nada mais é enviado', async () => {
			const lead = await criarLeadDaCaptura({ createdAt: new Date() })
			await passar()
			const [envio] = await enviosDo(lead.id)
			aos('2026-12-10T10:01:00')

			await forcar({
				entidade: 'lead',
				id: lead.id,
				de: 'NOVO',
				para: 'CONTATO_PENDENTE',
				direcao: 'AVANCAR',
			})

			expect((await enviosDo(lead.id))[0]?.expiraEm.getTime()).toBe(em('2026-12-10T10:01:00').getTime())
			expect((await passagemDo(lead.id))?.desfecho).toBe('MANUAL')
			const [evento] = await db.select().from(eventoAuditoria).where(eq(eventoAuditoria.acao, 'forcar_etapa'))
			expect(evento?.dados).toMatchObject({ retirado: { envioId: envio!.id, corretorId: CORRETOR_ID } })
			expect((await erroDe(aceitar(envio!.id))).code).toBe('ENVIO_RETIRADO')
			aos('2026-12-10T10:06:00')
			expect(await passar()).toMatchObject({ enviados: 0, devolvidos: 0 })
			expect(await enviosDo(lead.id)).toHaveLength(1)
		})

		it('o envio que ela tirou não conta para a pausa do corretor', async () => {
			const movido = await criarLeadDaCaptura({ createdAt: new Date() })
			await passar()
			aos('2026-12-10T10:01:00')
			await forcar({
				entidade: 'lead',
				id: movido.id,
				de: 'NOVO',
				para: 'CONTATO_PENDENTE',
				direcao: 'AVANCAR',
			})
			aos('2026-12-10T10:02:00')
			const perdido = await criarLeadDaCaptura({ createdAt: new Date() })
			await passar()
			expect((await enviosDo(perdido.id))[0]?.corretorId).toBe(CORRETOR_ID)

			// o segundo envio vence às 10h07: com o tirado, seriam dois seguidos
			aos('2026-12-10T10:08:00')
			expect(await passar()).toMatchObject({ pausados: 0 })
		})

		it('o lead que ela moveu antes da passada não entra na distribuição', async () => {
			const lead = await criarLeadDaCaptura({ createdAt: new Date() })
			await forcar({
				entidade: 'lead',
				id: lead.id,
				de: 'NOVO',
				para: 'CONTATO_PENDENTE',
				direcao: 'AVANCAR',
			})

			expect(await passar()).toMatchObject({ matriculados: 0, enviados: 0 })
			expect(await passagemDo(lead.id)).toBeUndefined()
		})
	})

	describe('2b · o contato que a gerente registra tira o lead da distribuição (decisão do Gabriel, 22/12)', () => {
		const registrar = (leadId: string) =>
			testBed
				.resolve<RegistrarContato>(RegistrarContato)
				.execute({ id: leadId, estado: 'CONTATO_PENDENTE' as never }, como(gerente))

		it('o envio pendente acaba, o corretor não aceita depois, e nada mais é enviado', async () => {
			const lead = await criarLeadDaCaptura({ createdAt: new Date() })
			await passar()
			const [envio] = await enviosDo(lead.id)
			aos('2026-12-10T10:01:00')

			await registrar(lead.id)

			expect((await enviosDo(lead.id))[0]?.expiraEm.getTime()).toBe(em('2026-12-10T10:01:00').getTime())
			expect((await passagemDo(lead.id))?.desfecho).toBe('MANUAL')
			const [evento] = await db
				.select()
				.from(eventoAuditoria)
				.where(eq(eventoAuditoria.acao, 'registrar_contato'))
			expect(evento?.dados).toMatchObject({ retirado: { envioId: envio!.id, corretorId: CORRETOR_ID } })
			expect((await erroDe(aceitar(envio!.id))).code).toBe('ENVIO_RETIRADO')
			aos('2026-12-10T10:06:00')
			expect(await passar()).toMatchObject({ enviados: 0, devolvidos: 0 })
			expect(await enviosDo(lead.id)).toHaveLength(1)
		})

		it('o lead em que ela registrou contato antes da passada não entra na distribuição', async () => {
			const lead = await criarLeadDaCaptura({ createdAt: new Date() })
			await registrar(lead.id)

			expect(await passar()).toMatchObject({ matriculados: 0, enviados: 0 })
			expect(await passagemDo(lead.id)).toBeUndefined()
		})
	})

	describe('3 · a marca "por fora" passa pelos eventos da distribuição', () => {
		it('envio, devolução e cobrança depois do avanço não apagam a marca; um evento da pessoa apaga', async () => {
			const lead = await aceitoAs10()
			aos('2026-12-10T10:30:00')
			await forcar({
				entidade: 'lead',
				id: lead.id,
				de: 'NOVO',
				para: 'CONTATO_PENDENTE',
				direcao: 'AVANCAR',
			})
			expect(await porForaNaA02(lead.id)).toBe(true)

			// a passada que corria junto com o avanço gravou depois dele (a corrida que a rotina de minuto permite)
			for (const [i, acao] of ACOES_DA_DISTRIBUICAO_NO_LEAD.entries()) {
				await db.insert(eventoAuditoria).values({
					id: crypto.randomUUID(),
					acao,
					autorTipo: 'SISTEMA',
					entidade: 'lead',
					entidadeId: lead.id,
					dados: {},
					// o `em` da trilha é o relógio do banco, e não o falso do teste: depois do avanço, de verdade
					em: sql`now() + ${i + 1} * interval '1 second'`,
				})
			}
			aos('2026-12-10T14:00:00')
			await passar()
			expect(await porForaNaA02(lead.id)).toBe(true)

			await testBed
				.resolve<RegistrarContato>(RegistrarContato)
				.execute({ id: lead.id, estado: 'CONTATO_REALIZADO' as never }, como(corretor(CORRETOR_ID)))
			expect(await porForaNaA02(lead.id)).toBe(false)
		})

		it('a pausa automática grava no usuário, e não toca o lead', async () => {
			const lead = await criarLeadDaCaptura({ createdAt: new Date() })
			await forcar({
				entidade: 'lead',
				id: lead.id,
				de: 'NOVO',
				para: 'CONTATO_PENDENTE',
				direcao: 'AVANCAR',
			})
			for (const hora of ['10:00', '10:06']) {
				aos(`2026-12-10T${hora}:00`)
				await criarLeadDaCaptura({ createdAt: new Date() })
				await passar()
			}
			aos('2026-12-10T10:12:00')
			expect(await passar()).toMatchObject({ pausados: 1 })
			expect(await porForaNaA02(lead.id)).toBe(true)
		})
	})

	describe('4 · o aviso da gerente não duplica o aviso próprio para o corretor', () => {
		it('o contato que ela registra no lead aceito: um aviso só, e a cobrança não sai depois', async () => {
			const lead = await aceitoAs10()
			const antes = await vistos(CORRETOR_ID)
			aos('2026-12-10T10:30:00')
			await testBed
				.resolve<RegistrarContato>(RegistrarContato)
				.execute({ id: lead.id, estado: 'CONTATO_PENDENTE' as never }, como(gerente))

			expect(await novosDe(CORRETOR_ID, antes)).toEqual(['ACAO_DA_GERENTE'])
			aos('2026-12-10T14:00:00')
			expect(await passar()).toMatchObject({ cobrados: 0, gerenteAvisada: 0 })
			expect(await novosDe(CORRETOR_ID, antes)).toEqual(['ACAO_DA_GERENTE'])
		})

		it('o avanço do lead aceito: um aviso só ao corretor', async () => {
			const lead = await aceitoAs10()
			const antes = await vistos(CORRETOR_ID)
			await forcar({ entidade: 'lead', id: lead.id, de: 'NOVO', para: 'EM_AVALIACAO', direcao: 'AVANCAR' })

			expect(await novosDe(CORRETOR_ID, antes)).toEqual(['ACAO_DA_GERENTE'])
		})

		it('o envio à mão que tira o lead da distribuição: o destino recebe só o lead enviado', async () => {
			const lead = await criarLeadDaCaptura({ createdAt: new Date() })
			await passar()
			const antes = await vistos(OUTRO_CORRETOR)
			const doCorretor = await vistos(CORRETOR_ID)
			await testBed
				.resolve<EnviarLead>(EnviarLead)
				.execute({ id: lead.id, corretorId: OUTRO_CORRETOR, responsavelEsperadoId: null }, como(gerente))

			expect(await novosDe(OUTRO_CORRETOR, antes)).toEqual(['LEAD_ENVIADO'])
			// quem perdeu o envio não recebe aviso nenhum (o motivo vem no aceite: `ENVIO_RETIRADO`)
			expect(await novosDe(CORRETOR_ID, doCorretor)).toEqual([])
		})
	})
	/**
	 * N4–N6 da revisão 2 da #439: o vínculo que funde o lead da captura no lead do cliente apaga o da captura, e os
	 * eventos dele ficam com o id que sumiu. A leitura segue a fusão pelo `vincular_lead` (o lead que ficou guarda o id
	 * do que foi absorvido): o que a gerente fez em qualquer dos dois lados continua valendo, e a cobrança segue quem
	 * aceitou.
	 */
	describe('5 · a fusão do vínculo não perde o que a gerente fez nem a cobrança (revisão 2 da #439)', () => {
		const pausa = () => testBed.resolve<DefinirPausaNaDistribuicao>(DefinirPausaNaDistribuicao)
		const vincular = (daCapturaId: string, alvo: { clienteId: string } | { cpf: string }) =>
			testBed
				.resolve<VincularLeadAoCliente>(VincularLeadAoCliente)
				.execute({ id: daCapturaId, ...alvo }, como(gerente))
		const recusar = (envioId: string, corretorId: string) =>
			testBed.resolve<RecusarLead>(RecusarLead).execute({ id: envioId }, como(corretor(corretorId)))
		const registrar = (leadId: string, quem: AuthenticatedUser) =>
			testBed
				.resolve<RegistrarContato>(RegistrarContato)
				.execute({ id: leadId, estado: 'CONTATO_PENDENTE' as never }, como(quem))
		const automaticosDo = async (leadId: string) =>
			(await enviosDo(leadId)).filter(e => e.enviadoPor === null)
		const dadosDoVinculo = async () =>
			(await db.select().from(eventoAuditoria).where(eq(eventoAuditoria.acao, 'vincular_lead')))[0]?.dados

		const CAMINHOS = ['o envio à mão', 'o "Avançar para…"', 'o contato registrado'] as const
		type Caminho = (typeof CAMINHOS)[number]
		const LADOS = ['no lead da captura (o que some)', 'no lead do cliente (o que fica)'] as const
		/** A gerente tira o lead da distribuição por um dos três caminhos. */
		const tirar = async (caminho: Caminho, leadId: string) => {
			if (caminho === 'o envio à mão') {
				await testBed
					.resolve<EnviarLead>(EnviarLead)
					.execute({ id: leadId, corretorId: OUTRO_CORRETOR, responsavelEsperadoId: null }, como(gerente))
				// o vínculo recusa envio esperando o aceite: o destino recusa
				const [ultimo] = (await enviosDo(leadId)).slice(-1)
				await recusar(ultimo!.id, OUTRO_CORRETOR)
				return
			}
			if (caminho === 'o "Avançar para…"') {
				await forcar({
					entidade: 'lead',
					id: leadId,
					de: 'NOVO',
					para: 'CONTATO_PENDENTE',
					direcao: 'AVANCAR',
				})
				return
			}
			await registrar(leadId, gerente)
		}
		/** Válido: o vínculo relê o cliente pela entidade. O cliente novo (sem fusão) usa outro. */
		const CPF_DO_CLIENTE = '52998224725'
		const CPF_NOVO = '11144477735'
		/** Antes de ligar (9 h): o lead não entra sozinho na distribuição. */
		const ANTES_DE_LIGAR = em('2026-12-10T08:00:00')

		describe('N4 · o envio que a gerente tirou continua tirado depois da fusão', () => {
			for (const lado of LADOS) {
				for (const caminho of CAMINHOS) {
					it(`${caminho}, ${lado}: o aceite diz ENVIO_RETIRADO, e o envio não conta para a pausa`, async () => {
						const naCaptura = lado === LADOS[0]
						const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
						const daCaptura = await criarLeadDaCaptura({ createdAt: naCaptura ? new Date() : ANTES_DE_LIGAR })
						const doCliente = await criarLead({
							clienteId: cliente.id,
							createdAt: naCaptura ? ANTES_DE_LIGAR : new Date(),
						})
						const movido = naCaptura ? daCaptura : doCliente
						await passar()
						const [envio] = await enviosDo(movido.id)
						expect(envio?.corretorId).toBe(CORRETOR_ID)
						aos('2026-12-10T10:01:00')
						await tirar(caminho, movido.id)

						await vincular(daCaptura.id, { clienteId: cliente.id })

						expect((await erroDe(aceitar(envio!.id))).code).toBe('ENVIO_RETIRADO')
						aos('2026-12-10T10:02:00')
						const perdido = await criarLeadDaCaptura({ createdAt: new Date() })
						await passar()
						expect((await enviosDo(perdido.id))[0]?.corretorId).toBe(CORRETOR_ID)
						// o segundo envio vence às 10h07: com o tirado, seriam dois seguidos
						aos('2026-12-10T10:08:00')
						expect(await passar()).toMatchObject({ pausados: 0 })
					})
				}
			}

			it('controle: o vínculo sem fusão (cliente novo) continua igual', async () => {
				const daCaptura = await criarLeadDaCaptura({ createdAt: new Date() })
				await passar()
				const [envio] = await enviosDo(daCaptura.id)
				aos('2026-12-10T10:01:00')
				await tirar('o "Avançar para…"', daCaptura.id)

				await vincular(daCaptura.id, { cpf: CPF_NOVO })
				expect(await dadosDoVinculo()).toMatchObject({ fundido: false })

				expect((await erroDe(aceitar(envio!.id))).code).toBe('ENVIO_RETIRADO')
			})
		})

		describe('N6 · o lead que a gerente moveu não volta à distribuição pela fusão', () => {
			for (const lado of LADOS) {
				for (const caminho of CAMINHOS) {
					it(`${caminho}, ${lado}: a passagem acaba como MANUAL, sem envio a ninguém`, async () => {
						const naCaptura = lado === LADOS[0]
						const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
						const novoDoLado = (captura: boolean) =>
							captura
								? criarLeadDaCaptura({ createdAt: new Date() })
								: criarLead({ clienteId: cliente.id, createdAt: new Date() })
						const movido = await novoDoLado(naCaptura)
						await tirar(caminho, movido.id)
						// o outro lead entra na distribuição sem ninguém para receber: a passagem fica aberta, sem envio
						await pausa().execute({ ids: [CORRETOR_ID], opcao: 'ATE_AMANHA' }, como(gerente))
						aos('2026-12-10T10:01:00')
						const outro = await novoDoLado(!naCaptura)
						expect(await passar()).toMatchObject({ matriculados: 1, enviados: 0 })
						const [daCaptura, doCliente] = naCaptura ? [movido, outro] : [outro, movido]

						await vincular(daCaptura.id, { clienteId: cliente.id })
						await pausa().execute({ ids: [CORRETOR_ID], opcao: 'VOLTAR' }, como(gerente))

						aos('2026-12-10T10:02:00')
						expect(await passar()).toMatchObject({ enviados: 0 })
						expect((await passagemDo(doCliente.id))?.desfecho).toBe('MANUAL')
						expect(await automaticosDo(doCliente.id)).toHaveLength(0)
					})
				}
			}

			it('duas capturas fundidas no mesmo lead: o que a gerente fez na primeira vale para a segunda', async () => {
				const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
				const doCliente = await criarLead({ clienteId: cliente.id, createdAt: ANTES_DE_LIGAR })
				const primeira = await criarLeadDaCaptura({ createdAt: new Date() })
				await tirar('o "Avançar para…"', primeira.id)
				await vincular(primeira.id, { clienteId: cliente.id })
				await pausa().execute({ ids: [CORRETOR_ID], opcao: 'ATE_AMANHA' }, como(gerente))
				aos('2026-12-10T10:01:00')
				const segunda = await criarLeadDaCaptura({ createdAt: new Date() })
				expect(await passar()).toMatchObject({ matriculados: 1, enviados: 0 })

				await vincular(segunda.id, { clienteId: cliente.id })
				await pausa().execute({ ids: [CORRETOR_ID], opcao: 'VOLTAR' }, como(gerente))

				aos('2026-12-10T10:02:00')
				expect(await passar()).toMatchObject({ enviados: 0 })
				expect((await passagemDo(doCliente.id))?.desfecho).toBe('MANUAL')
			})

			it('a fusão em cadeia (A em B, B em C) segue até o primeiro', async () => {
				// o vínculo de hoje não funde um lead com cliente (`LEAD_JA_VINCULADO`): a cadeia é gravada à mão
				const a = await criarLeadDaCaptura({ createdAt: ANTES_DE_LIGAR })
				await tirar('o "Avançar para…"', a.id)
				const b = await criarLeadDaCaptura({ createdAt: ANTES_DE_LIGAR })
				await pausa().execute({ ids: [CORRETOR_ID], opcao: 'ATE_AMANHA' }, como(gerente))
				const c = await criarLeadDaCaptura({ createdAt: new Date() })
				expect(await passar()).toMatchObject({ matriculados: 1, enviados: 0 })
				for (const [ficou, absorvido] of [
					[b.id, a.id],
					[c.id, b.id],
				]) {
					await db.insert(eventoAuditoria).values({
						id: crypto.randomUUID(),
						acao: 'vincular_lead',
						autorTipo: 'USUARIO',
						entidade: 'lead',
						entidadeId: ficou!,
						dados: { leadDaCapturaId: absorvido, fundido: true },
					})
				}
				await pausa().execute({ ids: [CORRETOR_ID], opcao: 'VOLTAR' }, como(gerente))

				aos('2026-12-10T10:02:00')
				expect(await passar()).toMatchObject({ enviados: 0 })
				expect((await passagemDo(c.id))?.desfecho).toBe('MANUAL')
			})

			it('controle: sem nada da gerente, a distribuição segue com o lead que ficou', async () => {
				const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
				const doCliente = await criarLead({ clienteId: cliente.id, createdAt: ANTES_DE_LIGAR })
				await pausa().execute({ ids: [CORRETOR_ID], opcao: 'ATE_AMANHA' }, como(gerente))
				const daCaptura = await criarLeadDaCaptura({ createdAt: new Date() })
				await passar()
				await vincular(daCaptura.id, { clienteId: cliente.id })
				await pausa().execute({ ids: [CORRETOR_ID], opcao: 'VOLTAR' }, como(gerente))

				aos('2026-12-10T10:02:00')
				expect(await passar()).toMatchObject({ enviados: 1 })
				expect(await automaticosDo(doCliente.id)).toHaveLength(1)
			})
		})

		describe('irmão · a devolução da captura continua valendo depois da fusão (N1)', () => {
			it('o último envio perdido do lead que voltou à gerente conta para a pausa, mesmo fundido num cliente com corretor', async () => {
				await db.update(distribuicaoDeLeads).set({ tentativas: 1 })
				const daCaptura = await criarLeadDaCaptura({ createdAt: new Date() })
				await passar()
				aos('2026-12-10T10:06:00')
				expect(await passar()).toMatchObject({ devolvidos: 1 })
				const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE, corretorId: OUTRO_CORRETOR })
				await criarLead({ clienteId: cliente.id, createdAt: ANTES_DE_LIGAR })
				await vincular(daCaptura.id, { clienteId: cliente.id })

				aos('2026-12-10T10:07:00')
				const perdido = await criarLeadDaCaptura({ createdAt: new Date() })
				await passar()
				expect((await enviosDo(perdido.id))[0]?.corretorId).toBe(CORRETOR_ID)
				// o segundo envio vence às 10h12: com o da captura devolvida, são dois seguidos
				aos('2026-12-10T10:13:00')
				expect(await passar()).toMatchObject({ pausados: 1 })
			})

			it('a devolução antiga do lead que ficou não pune o envio de depois dela, que não deu para aceitar', async () => {
				const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
				const doCliente = await criarLead({ clienteId: cliente.id, createdAt: new Date() })
				// a passagem anterior dele, gravada à mão: perdido às 10h05 e devolvido às 10h06. O `em` da trilha é o relógio
				// do banco e não se altera; aqui ele precisa ser a hora do teste, antes do envio de depois
				await db.insert(envioDeLead).values({
					id: crypto.randomUUID(),
					leadId: doCliente.id,
					corretorId: CORRETOR_ID,
					enviadaEm: em('2026-12-10T10:00:00'),
					expiraEm: em('2026-12-10T10:05:00'),
				})
				await db.insert(distribuicaoDoLead).values({
					leadId: doCliente.id,
					entrouEm: em('2026-12-10T10:00:00'),
					desfecho: 'DEVOLVIDO',
					encerradaEm: em('2026-12-10T10:06:00'),
				})
				await db.insert(eventoAuditoria).values({
					id: crypto.randomUUID(),
					acao: 'devolver_lead_a_gerente',
					autorTipo: 'SISTEMA',
					entidade: 'lead',
					entidadeId: doCliente.id,
					clienteId: cliente.id,
					dados: { tentativas: 1 },
					em: em('2026-12-10T10:06:00'),
				})
				// a captura nova da mesma pessoa entra na distribuição, e a fusão reabre a passagem
				aos('2026-12-10T10:07:00')
				const daCaptura = await criarLeadDaCaptura({ createdAt: new Date() })
				await db.insert(distribuicaoDoLead).values({ leadId: daCaptura.id, entrouEm: new Date() })
				await vincular(daCaptura.id, { clienteId: cliente.id })
				aos('2026-12-10T10:08:00')
				expect(await passar()).toMatchObject({ enviados: 1 })
				expect((await enviosDo(doCliente.id)).map(e => e.corretorId)).toEqual([CORRETOR_ID, CORRETOR_ID])
				// com o envio esperando, o cliente ganha outro corretor: este não dava para aceitar
				await db
					.update(clienteTable)
					.set({ corretorId: OUTRO_CORRETOR })
					.where(eq(clienteTable.id, cliente.id))
				aos('2026-12-10T10:14:00')
				expect(await passar()).toMatchObject({ pausados: 0 })
			})
		})

		describe('N5 · a cobrança do lead aceito segue o corretor que aceitou', () => {
			it('aceito e vinculado com fusão: cobra com 1 h do aceite e avisa a gerente com 3 h', async () => {
				const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
				const doCliente = await criarLead({ clienteId: cliente.id, createdAt: ANTES_DE_LIGAR })
				const daCaptura = await aceitoAs10()
				aos('2026-12-10T10:10:00')
				await vincular(daCaptura.id, { clienteId: cliente.id })
				expect(await dadosDoVinculo()).toMatchObject({ fundido: true, distribuicao: true })

				aos('2026-12-10T10:59:00')
				expect(await passar()).toMatchObject({ cobrados: 0 })
				aos('2026-12-10T11:00:00')
				expect(await passar()).toMatchObject({ cobrados: 1 })
				aos('2026-12-10T13:00:00')
				expect(await passar()).toMatchObject({ gerenteAvisada: 1 })
				expect((await passagemDo(doCliente.id))?.desfecho).toBe('ACEITO')
			})

			it('o contato que o corretor registrou no lead da captura, antes da fusão, encerra a cobrança', async () => {
				const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
				const doCliente = await criarLead({ clienteId: cliente.id, createdAt: ANTES_DE_LIGAR })
				const daCaptura = await aceitoAs10()
				aos('2026-12-10T10:30:00')
				await registrar(daCaptura.id, corretor(CORRETOR_ID))
				aos('2026-12-10T10:40:00')
				await vincular(daCaptura.id, { clienteId: cliente.id })

				aos('2026-12-10T14:00:00')
				expect(await passar()).toMatchObject({ cobrados: 0, gerenteAvisada: 0 })
				// a passagem aceita passou ao lead que ficou, e o contato de antes da fusão a encerrou
				expect((await passagemDo(doCliente.id))?.cobrancaEncerradaEm).toBeInstanceOf(Date)
			})

			it('as duas aceitas: fica a do responsável pelo lead que ficou, e quem não é não é cobrado', async () => {
				// o lead do cliente foi aceito pelo Outro Corretor às 10 h...
				await pausa().execute({ ids: [CORRETOR_ID], opcao: 'ATE_AMANHA' }, como(gerente))
				await pausa().execute({ ids: [OUTRO_CORRETOR], opcao: 'VOLTAR' }, como(gerente))
				const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
				const doCliente = await criarLead({ clienteId: cliente.id, createdAt: new Date() })
				await passar()
				await aceitar((await enviosDo(doCliente.id))[0]!.id, OUTRO_CORRETOR)
				await passar()
				// ...e o cliente passou ao Corretor de Teste (como a transferência da carteira faz), que aceitou a captura
				await db.update(clienteTable).set({ corretorId: CORRETOR_ID }).where(eq(clienteTable.id, cliente.id))
				await pausa().execute({ ids: [OUTRO_CORRETOR], opcao: 'ATE_AMANHA' }, como(gerente))
				await pausa().execute({ ids: [CORRETOR_ID], opcao: 'VOLTAR' }, como(gerente))
				aos('2026-12-10T10:30:00')
				const daCaptura = await criarLeadDaCaptura({ createdAt: new Date() })
				await passar()
				const [daCapturaEnvio] = await enviosDo(daCaptura.id)
				await aceitar(daCapturaEnvio!.id)
				await passar()
				aos('2026-12-10T10:40:00')
				await vincular(daCaptura.id, { clienteId: cliente.id })

				aos('2026-12-10T11:00:00')
				expect(await passar()).toMatchObject({ cobrados: 0 })
				aos('2026-12-10T11:30:00')
				expect(await passar()).toMatchObject({ cobrados: 1 })
				expect((await passagemDo(doCliente.id))?.envioAceitoId).toBe(daCapturaEnvio!.id)
				expect((await avisosDe(OUTRO_CORRETOR)).filter(n => n.tipo === 'LEAD_SEM_CONTATO')).toHaveLength(0)
			})

			it('as duas aceitas pelo mesmo corretor: conta do primeiro aceite, e o contato feito desde ele encerra', async () => {
				const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
				const doCliente = await aceitoAs10(cliente.id)
				aos('2026-12-10T10:20:00')
				await registrar(doCliente.id, corretor(CORRETOR_ID))
				aos('2026-12-10T10:30:00')
				const daCaptura = await criarLeadDaCaptura({ createdAt: new Date() })
				await passar()
				await aceitar((await enviosDo(daCaptura.id))[0]!.id)
				await passar()
				aos('2026-12-10T10:40:00')
				await vincular(daCaptura.id, { clienteId: cliente.id })
				expect(await dadosDoVinculo()).toMatchObject({ distribuicaoEncerrada: true })

				aos('2026-12-10T14:00:00')
				expect(await passar()).toMatchObject({ cobrados: 0, gerenteAvisada: 0 })
				expect((await passagemDo(doCliente.id))?.cobrancaEncerradaEm).toBeInstanceOf(Date)
			})

			it('o lead que fica já aceito: a cobrança dele segue, e o vínculo registra que a passagem da captura acabou', async () => {
				const cliente = await criarCliente({ cpf: CPF_DO_CLIENTE })
				const doCliente = await aceitoAs10(cliente.id)
				await pausa().execute({ ids: [CORRETOR_ID], opcao: 'ATE_AMANHA' }, como(gerente))
				aos('2026-12-10T10:10:00')
				const daCaptura = await criarLeadDaCaptura({ createdAt: new Date() })
				await passar()
				expect(await passagemDo(daCaptura.id)).toMatchObject({ desfecho: null })

				await vincular(daCaptura.id, { clienteId: cliente.id })

				expect(await dadosDoVinculo()).toMatchObject({ fundido: true, distribuicaoEncerrada: true })
				expect(await dadosDoVinculo()).not.toHaveProperty('distribuicao')
				expect(await db.select().from(distribuicaoDoLead)).toHaveLength(1)
				aos('2026-12-10T11:00:00')
				expect(await passar()).toMatchObject({ cobrados: 1 })
				expect((await passagemDo(doCliente.id))?.desfecho).toBe('ACEITO')
			})

			it('controle: aceito e vinculado sem fusão, a cobrança continua igual', async () => {
				const daCaptura = await aceitoAs10()
				aos('2026-12-10T10:10:00')
				await vincular(daCaptura.id, { cpf: CPF_NOVO })

				aos('2026-12-10T11:00:00')
				expect(await passar()).toMatchObject({ cobrados: 1 })
				aos('2026-12-10T13:00:00')
				expect(await passar()).toMatchObject({ gerenteAvisada: 1 })
			})
		})
	})
})
