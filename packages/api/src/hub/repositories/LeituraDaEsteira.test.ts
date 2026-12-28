import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { DrizzleCarteiraDoCorretor } from '@equipe/repositories/DrizzleCarteiraDoCorretor'
import { classificar, type FiltroDaEsteira, montarEsteira } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import {
	conversa,
	distribuicaoDeLeads,
	envioDeLead,
	followUp,
	metaDeVenda,
	usuario,
} from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarDocumento,
	criarEmpreendimento,
	criarEvento,
	criarInteresse,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarProcesso,
	criarUnidade,
	criarVisita,
	diasAtras,
	OUTRO_CORRETOR,
	semearContasDeAcesso,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import type { InjectionToken } from 'tsyringe-neo'
import { documentacaoQueFalta } from './DrizzleLeiturasDoCorretor'
import { LeiturasDoHub } from './LeiturasDoHub'

/** Longe do relógio do banco de propósito: quem ler o `now()` dele erra aqui. */
const AGORA = new Date('2026-09-23T15:00:00-03:00')
const MES = '2026-09'
const dias = (n: number) => diasAtras(n, AGORA)
const minutos = (n: number) => new Date(AGORA.getTime() - n * 60_000)
const CORRETOR = { id: CORRETOR_ID, nome: 'Corretor de Teste' }
const OUTRO = { id: OUTRO_CORRETOR, nome: 'Outro Corretor' }

describe('hub · leitura da esteira', () => {
	let bed: TestBed
	let empreendimentoId: string
	const ler = (filtro: FiltroDaEsteira = {}, mes = MES) =>
		bed
			.resolve<LeiturasDoHub>(LeiturasDoHub as unknown as InjectionToken<LeiturasDoHub>)
			.esteira(AGORA, mes, filtro, ADMIN_ID)
	const pessoa = async (id: string) => {
		const achadas = (await ler()).pessoas.filter(p => p.id === id)
		expect(achadas).toHaveLength(1)
		return achadas[0] as (typeof achadas)[number]
	}

	const novoCliente = (dados: Parameters<typeof criarCliente>[0] = {}) =>
		criarCliente({ corretorId: CORRETOR_ID, createdAt: dias(60), ...dados })
	const enviar = (leadId: string, dados: Partial<typeof envioDeLead.$inferInsert> = {}) =>
		db.insert(envioDeLead).values({
			id: randomUUID(),
			leadId,
			corretorId: CORRETOR_ID,
			enviadoPor: ADMIN_ID,
			enviadaEm: minutos(20),
			expiraEm: minutos(15),
			...dados,
		})
	const visitar = async (
		clienteId: string,
		dados: { inicioEm: Date } & Partial<Parameters<typeof criarVisita>[0]>,
	) => {
		const unidadeId = (await criarUnidade(empreendimentoId)).id
		const interesse = await criarInteresse({ clienteId, unidadeId })
		return criarVisita({
			interesseId: interesse.id,
			clienteId,
			unidadeId,
			corretorId: CORRETOR_ID,
			createdAt: dias(20),
			...dados,
		})
	}
	const negociar = async (clienteId: string, dados: Partial<Parameters<typeof criarNegociacao>[0]> = {}) =>
		criarNegociacao({
			clienteId,
			unidadeId: (await criarUnidade(empreendimentoId)).id,
			corretorId: CORRETOR_ID,
			createdAt: dias(15),
			updatedAt: dias(15),
			...dados,
		})
	const vender = (clienteId: string, em: Date, dados: Partial<Parameters<typeof criarNegociacao>[0]> = {}) =>
		negociar(clienteId, {
			etapa: 'IMOVEL_ENTREGUE',
			contratoAssinadoEm: em,
			vgv: '180000.00',
			encerradaEm: em,
			...dados,
		})
	const cancelada = (em: Date) => ({ etapa: 'CANCELADA', encerradaEm: em, motivoEncerramento: 'x' }) as const
	const evento = (acao: string, em: Date, dados: Partial<Parameters<typeof criarEvento>[0]> = {}) =>
		criarEvento({ acao, em, autorTipo: 'USUARIO', autorId: CORRETOR_ID, ...dados })
	const meta = (corretorId: string, quantidade: number, mes = MES) =>
		db.insert(metaDeVenda).values({ id: randomUUID(), corretorId, mes, quantidade, definidaPor: ADMIN_ID })

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		empreendimentoId = (await criarEmpreendimento()).id
	})
	afterAll(() => bed.destroy())

	it('envia para o corretor ativo e a outra gerente, a mesma resposta da Lista', async () => {
		const [inativo, outra] = [randomUUID(), randomUUID()]
		await semearContasDeAcesso(inativo, outra)
		await db.insert(usuario).values([
			{ id: inativo, nome: 'Saiu', email: 'saiu@dw.com', papel: Papel.CORRETOR, ativo: false },
			{ id: outra, nome: 'Outra Gerente', email: 'outra@dw.com', papel: Papel.GERENTE },
		])
		const leituras = bed.resolve<LeiturasDoHub>(LeiturasDoHub as unknown as InjectionToken<LeiturasDoHub>)

		const { paraEnviar, voce } = await ler()
		const lista = await leituras.leadsDoGerente(AGORA, {}, ADMIN_ID)

		expect(paraEnviar.map(u => u.id).sort()).toEqual([CORRETOR_ID, OUTRO_CORRETOR, outra].sort())
		expect(voce?.id).toBe(ADMIN_ID)
		expect({ paraEnviar, voce }).toEqual({ paraEnviar: lista.paraEnviar, voce: lista.voce })
	})

	it('uma pessoa com 2 envios, 2 visitas e 2 negociações vem uma vez', async () => {
		const c = await novoCliente({ nome: 'Maria' })
		const l = await criarLead({
			clienteId: c.id,
			estado: 'CONTATO_REALIZADO',
			origem: 'INSTAGRAM',
			campanha: 'camp',
			anuncio: '12 · Vale',
			createdAt: dias(40),
			updatedAt: dias(30),
		})
		await enviar(l.id, { corretorId: OUTRO_CORRETOR, recusadaEm: minutos(18) })
		// a de maior `ordem`, embora a hora do envio seja anterior
		await enviar(l.id, { enviadaEm: minutos(30), expiraEm: minutos(25), aceitaEm: minutos(28) })
		await visitar(c.id, { inicioEm: dias(-2), createdAt: dias(9) })
		await visitar(c.id, { inicioEm: dias(3), createdAt: dias(4), estado: 'REALIZADA' })
		await negociar(c.id, cancelada(dias(5)))
		const viva = await negociar(c.id)
		await criarProcesso({
			negociacaoId: viva.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'CANCELADO',
			criadoEm: dias(14),
			atualizadoEm: dias(13),
			encerradoEm: dias(13),
		})
		await criarProcesso({
			negociacaoId: viva.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'SIMULACAO',
			criadoEm: dias(12),
			atualizadoEm: dias(11),
		})

		const { fatos, ...resto } = await pessoa(l.id)

		expect(resto).toEqual({
			id: l.id,
			nome: 'Maria',
			origem: { canal: 'INSTAGRAM', campanha: 'camp', anuncio: '12 · Vale', link: null },
		})
		expect(fatos).toEqual({
			lead: { estado: 'CONTATO_REALIZADO', criadoEm: dias(40), atualizadoEm: dias(30), voltouEm: null },
			responsavel: CORRETOR,
			envio: {
				situacao: 'ACEITO',
				corretor: CORRETOR,
				enviadoEm: minutos(30),
				expiraEm: minutos(25),
				fim: minutos(28),
				distribuicao: null,
			},
			visita: {
				estado: 'AGENDADA',
				criadaEm: dias(9),
				inicioEm: dias(-2),
				fimEm: new Date(dias(-2).getTime() + 3_600_000),
			},
			negociacao: { viva: true, criadaEm: dias(15), movimentoEm: dias(15) },
			processo: { etapa: 'SIMULACAO', movimentoEm: dias(11), encerradoEm: null },
			documentosFaltando: 3,
			followUp: null,
			contratoEm: null,
			vinculadoEm: null,
			registroEm: dias(40),
		})
	})

	it('o lead da captura vem com o nome dele, o responsável e sem os fatos de cliente', async () => {
		const l = await criarLeadDaCaptura({ nome: 'João', responsavelId: OUTRO_CORRETOR, createdAt: dias(1) })
		const { nome, origem, fatos } = await pessoa(l.id)
		expect(nome).toBe('João')
		expect(origem).toEqual({ canal: null, campanha: null, anuncio: null, link: null })
		expect(fatos.responsavel).toEqual(OUTRO)
		expect([fatos.envio, fatos.visita, fatos.negociacao, fatos.processo, fatos.followUp]).toEqual([
			null,
			null,
			null,
			null,
			null,
		])
		expect(fatos.documentosFaltando).toBe(0)
		expect(fatos.registroEm).toEqual(dias(1))
	})

	it('a situação do envio é a do relógio recebido, e o fim é a resposta ou o prazo', async () => {
		const criar = async (dados: Parameters<typeof enviar>[1]) => {
			const l = await criarLeadDaCaptura({ createdAt: dias(1) })
			await enviar(l.id, dados)
			const { envio } = (await pessoa(l.id)).fatos
			return [envio?.situacao, envio?.fim.getTime()]
		}
		expect(await criar({ expiraEm: minutos(-1) })).toEqual(['AGUARDANDO', minutos(-1).getTime()])
		expect(await criar({ expiraEm: AGORA })).toEqual(['EXPIRADO', AGORA.getTime()])
		expect(await criar({ recusadaEm: minutos(17) })).toEqual(['RECUSADO', minutos(17).getTime()])
	})

	it('o envio da distribuição automática traz a tentativa, a mesma da Lista; o da gerente, não', async () => {
		const auto = { enviadoPor: null, enviadaEm: minutos(2), expiraEm: minutos(-3) }
		const l = await criarLeadDaCaptura({ createdAt: dias(1) })
		const daGerente = await criarLeadDaCaptura({ createdAt: dias(1) })
		await enviar(daGerente.id, { expiraEm: minutos(-3) })
		await enviar(l.id, auto)
		const distribuicaoDe = async (id: string) => (await pessoa(id)).fatos.envio?.distribuicao
		expect(await distribuicaoDe(l.id)).toEqual({ tentativa: 1, de: 3 })
		expect(await distribuicaoDe(daGerente.id)).toBeNull()

		await db.insert(distribuicaoDeLeads).values({ tentativas: 4 })
		await enviar(l.id, { ...auto, corretorId: OUTRO_CORRETOR })
		expect(await distribuicaoDe(l.id)).toEqual({ tentativa: 2, de: 4 })
		const lista = await bed
			.resolve<LeiturasDoHub>(LeiturasDoHub as unknown as InjectionToken<LeiturasDoHub>)
			.leadsDoGerente(AGORA, {}, ADMIN_ID)
		expect(await distribuicaoDe(l.id)).toEqual(lista.leads.find(x => x.id === l.id)?.envio?.distribuicao)
	})

	describe('cliente sem lead', () => {
		const vem = async (clienteId: string) => (await ler()).pessoas.some(p => p.id === clienteId)

		it('entra com visita agendada, visita realizada há 29 dias ou negociação viva', async () => {
			const agendada = await novoCliente()
			await visitar(agendada.id, { inicioEm: dias(-1) })
			const realizada = await novoCliente()
			await visitar(realizada.id, { inicioEm: dias(29), estado: 'REALIZADA' })
			const negociando = await novoCliente()
			await negociar(negociando.id)

			for (const c of [agendada, realizada, negociando]) {
				const p = await pessoa(c.id)
				expect(p.fatos.lead).toBeNull()
				expect(p.origem).toEqual({ canal: null, campanha: null, anuncio: null, link: null })
			}
		})

		it('não entra com visita realizada há 31 dias, só o que foi cancelado, só contrato, nem sem nada', async () => {
			const antiga = await novoCliente()
			await visitar(antiga.id, { inicioEm: dias(31), estado: 'REALIZADA' })
			const desmarcada = await novoCliente()
			await visitar(desmarcada.id, { inicioEm: dias(2), estado: 'CANCELADA' })
			const desistiu = await novoCliente()
			await negociar(desistiu.id, cancelada(dias(2)))
			const comprou = await novoCliente()
			await negociar(comprou.id, {
				etapa: 'CONTRATO_ASSINADO',
				contratoAssinadoEm: dias(2),
				vgv: '180000.00',
			})
			const parado = await novoCliente()

			for (const c of [antiga, desmarcada, desistiu, comprou, parado]) expect(await vem(c.id)).toBe(false)
		})
	})

	it('a negociação assinada vira contratoEm, a mais recente; a cancelada depois do contrato, a negociação', async () => {
		const c = await novoCliente()
		const l = await criarLead({ clienteId: c.id, createdAt: dias(50) })
		await vender(c.id, dias(40))
		await vender(c.id, dias(20))
		await vender(c.id, dias(10), { etapa: 'CANCELADA' })

		const { fatos } = await pessoa(l.id)
		expect(fatos.contratoEm).toEqual(dias(20))
		expect(fatos.negociacao).toEqual({ viva: false, criadaEm: dias(15), movimentoEm: dias(10) })
	})

	it('a única venda, cancelada depois da assinatura, volta a Corretor como negociação cancelada', async () => {
		const c = await novoCliente()
		const l = await criarLead({ clienteId: c.id, createdAt: dias(50) })
		await vender(c.id, dias(10), { etapa: 'CANCELADA', encerradaEm: dias(3) })

		const { fatos } = await pessoa(l.id)
		expect(fatos.contratoEm).toBeNull()
		expect(classificar(fatos, (await ler()).prazos, AGORA)).toMatchObject({
			coluna: 'CORRETOR',
			motivo: 'NEGOCIACAO_CANCELADA',
		})
	})

	describe('o contrato de antes da 0057, sem data', () => {
		it('CONTRATO_ASSINADO com o processo conforme parado há 90 dias está fora, e não em Crédito', async () => {
			const c = await novoCliente({ createdAt: dias(200) })
			const l = await criarLead({ clienteId: c.id, createdAt: dias(200) })
			const n = await negociar(c.id, {
				etapa: 'CONTRATO_ASSINADO',
				createdAt: dias(120),
				updatedAt: dias(90),
			})
			await criarProcesso({
				negociacaoId: n.id,
				abertoPor: CORRESPONDENTE_ID,
				etapa: 'CONFORME',
				criadoEm: dias(110),
				atualizadoEm: dias(90),
				encerradoEm: dias(90),
			})

			const { fatos } = await pessoa(l.id)
			expect(fatos.negociacao).toBeNull()
			expect(fatos.documentosFaltando).toBe(0)
			expect(fatos.contratoEm).toEqual(dias(90))
			expect(classificar(fatos, (await ler()).prazos, AGORA)).toBeNull()
		})

		it('IMOVEL_ENTREGUE está fora desde a entrega, e não em Visita', async () => {
			const c = await novoCliente({ createdAt: dias(200) })
			const l = await criarLead({ clienteId: c.id, createdAt: dias(200) })
			await visitar(c.id, { inicioEm: dias(130), createdAt: dias(140), estado: 'REALIZADA' })
			await negociar(c.id, {
				etapa: 'IMOVEL_ENTREGUE',
				createdAt: dias(120),
				encerradaEm: dias(80),
				updatedAt: dias(5),
			})

			const { fatos } = await pessoa(l.id)
			expect(fatos.contratoEm).toEqual(dias(80))
			expect(classificar(fatos, (await ler()).prazos, AGORA)).toBeNull()
		})
	})

	it('sem negociação viva, a última cancelada, com o encerramento como movimento', async () => {
		const c = await novoCliente()
		const l = await criarLead({ clienteId: c.id })
		await negociar(c.id, { ...cancelada(dias(9)), createdAt: dias(12) })
		await negociar(c.id, { ...cancelada(dias(3)), createdAt: dias(14) })

		const { fatos } = await pessoa(l.id)
		expect(fatos.negociacao).toEqual({ viva: false, criadaEm: dias(14), movimentoEm: dias(3) })
		expect(fatos.documentosFaltando).toBe(0)
	})

	describe('a visita marcada depois do crédito recusado, com a negociação ainda viva', () => {
		const recusar = async (comFollowUp: boolean) => {
			const c = await novoCliente()
			const l = await criarLead({ clienteId: c.id, createdAt: dias(60) })
			const n = await negociar(c.id, { etapa: 'FINANCIAMENTO_EM_ANDAMENTO', createdAt: dias(50) })
			const p = await criarProcesso({
				negociacaoId: n.id,
				abertoPor: CORRESPONDENTE_ID,
				etapa: 'CREDITO_NAO_APROVADO',
				criadoEm: dias(45),
				atualizadoEm: dias(40),
				encerradoEm: dias(40),
			})
			if (comFollowUp)
				await db.insert(followUp).values({
					id: randomUUID(),
					clienteId: c.id,
					negociacaoId: n.id,
					processoId: p.id,
					motivo: 'CREDITO_RECUSADO',
					proximoContatoEm: '2026-10-21',
					estado: 'ATIVO',
					criadoEm: dias(40),
				})
			return { c, l }
		}
		const posicaoDe = async (id: string) => {
			const { fatos } = await pessoa(id)
			expect(fatos.negociacao?.viva).toBe(true)
			expect(fatos.processo?.encerradoEm).toEqual(dias(40))
			return classificar(fatos, (await ler()).prazos, AGORA)
		}

		it('leva a Visita, sem vermelho', async () => {
			const { c, l } = await recusar(true)
			expect(await posicaoDe(l.id)).toBeNull()
			await visitar(c.id, { inicioEm: dias(-1), createdAt: dias(2) })
			const posicao = await posicaoDe(l.id)
			expect(posicao).toMatchObject({ coluna: 'VISITA', motivo: 'VISITA_MARCADA', parado: false })
			expect(posicao?.quando).toEqual(dias(-1))
		})

		it('a esquecida de antes da recusa não esconde a nova, mesmo sem follow-up', async () => {
			const { c, l } = await recusar(false)
			await visitar(c.id, { inicioEm: dias(46), createdAt: dias(48) })
			await visitar(c.id, { inicioEm: dias(-1), createdAt: dias(2) })
			expect((await posicaoDe(l.id))?.quando).toEqual(dias(-1))
		})

		it('nem a nova que já foi realizada', async () => {
			const { c, l } = await recusar(true)
			await visitar(c.id, { inicioEm: dias(46), createdAt: dias(48) })
			await visitar(c.id, { inicioEm: dias(1), createdAt: dias(2), estado: 'REALIZADA' })
			expect((await posicaoDe(l.id))?.motivo).toBe('VISITOU')
		})
	})

	it('o follow-up encerrado como RETOMOU não entra na escolha da visita', async () => {
		const c = await novoCliente()
		const n = await negociar(c.id, { ...cancelada(dias(20)), createdAt: dias(30) })
		await db.insert(followUp).values({
			id: randomUUID(),
			clienteId: c.id,
			negociacaoId: n.id,
			motivo: 'DESISTENCIA_PELA_PARCELA',
			proximoContatoEm: '2026-10-21',
			estado: 'ENCERRADO',
			encerramento: 'RETOMOU',
			criadoEm: dias(20),
			encerradoEm: dias(5),
		})
		await visitar(c.id, { inicioEm: dias(-1), createdAt: dias(10) })
		await visitar(c.id, { inicioEm: dias(-2), createdAt: dias(2), estado: 'CANCELADA' })
		const { visita } = (await pessoa(c.id)).fatos
		expect([visita?.estado, visita?.inicioEm.getTime()]).toEqual(['AGENDADA', dias(-1).getTime()])
	})

	describe('entre as visitas agendadas', () => {
		const inicioDaVisita = async (id: string) => (await pessoa(id)).fatos.visita?.inicioEm

		it('vale a mais próxima, e não a marcada por último', async () => {
			const c = await novoCliente()
			await visitar(c.id, { inicioEm: dias(-1), createdAt: dias(9) })
			await visitar(c.id, { inicioEm: dias(-6), createdAt: dias(2) })
			expect(await inicioDaVisita(c.id)).toEqual(dias(-1))
		})

		it('a que passou sem resultado vem antes da futura', async () => {
			const c = await novoCliente()
			await visitar(c.id, { inicioEm: dias(4), createdAt: dias(9) })
			await visitar(c.id, { inicioEm: dias(-1), createdAt: dias(2) })
			expect(await inicioDaVisita(c.id)).toEqual(dias(4))
		})

		it('a esquecida de antes do contrato não esconde a marcada depois dele', async () => {
			const c = await novoCliente()
			await vender(c.id, dias(10))
			await visitar(c.id, { inicioEm: dias(20), createdAt: dias(30) })
			await visitar(c.id, { inicioEm: dias(-1), createdAt: dias(2) })
			expect(await inicioDaVisita(c.id)).toEqual(dias(-1))
		})

		it('a esquecida de antes do follow-up não esconde a marcada depois dele', async () => {
			const c = await novoCliente()
			const n = await negociar(c.id, { ...cancelada(dias(12)), createdAt: dias(20) })
			await db.insert(followUp).values({
				id: randomUUID(),
				clienteId: c.id,
				negociacaoId: n.id,
				motivo: 'DESISTENCIA_PELA_PARCELA',
				proximoContatoEm: '2026-10-21',
				estado: 'ATIVO',
				criadoEm: dias(12),
			})
			await visitar(c.id, { inicioEm: dias(20), createdAt: dias(30) })
			await visitar(c.id, { inicioEm: dias(-1), createdAt: dias(2) })
			expect(await inicioDaVisita(c.id)).toEqual(dias(-1))
		})
	})

	it('o follow-up é o último, com o retomado', async () => {
		const c = await novoCliente()
		const l = await criarLead({ clienteId: c.id })
		const n = await negociar(c.id, { ...cancelada(dias(12)), createdAt: dias(20) })
		const base = {
			clienteId: c.id,
			negociacaoId: n.id,
			motivo: 'DESISTENCIA_PELA_PARCELA' as const,
			proximoContatoEm: '2026-10-21',
		}
		await db.insert(followUp).values([
			{ ...base, id: randomUUID(), estado: 'ATIVO', criadoEm: dias(10) },
			{
				...base,
				id: randomUUID(),
				estado: 'ENCERRADO',
				encerramento: 'SEM_INTERESSE',
				criadoEm: dias(12),
				encerradoEm: dias(11),
			},
		])
		const esperado = { ativo: true, encerramento: null, criadoEm: dias(10), encerradoEm: null }
		expect((await pessoa(l.id)).fatos.followUp).toEqual({ ...esperado, retomado: false })

		await negociar(c.id, { createdAt: dias(8) })
		expect((await pessoa(l.id)).fatos.followUp).toEqual({ ...esperado, retomado: true })
	})

	it('voltouEm é a última volta à fila pela Duda; vinculadoEm, o vínculo', async () => {
		const c = await novoCliente()
		const l = await criarLead({ clienteId: c.id })
		const conversaId = randomUUID()
		await db.insert(conversa).values({
			id: conversaId,
			canal: 'INSTAGRAM',
			contato: `ig-${conversaId}`,
			estado: 'ENTREGUE',
			leadId: l.id,
		})
		const entrega = (em: Date, dados: Record<string, unknown>, entidadeId = conversaId) =>
			criarEvento({ acao: 'entregar_lead', entidade: 'conversa', entidadeId, dados, em })
		await entrega(dias(6), { novo: false, voltouAFila: true })
		await entrega(dias(2), { novo: false })
		await entrega(dias(1), { novo: false, voltouAFila: true }, randomUUID())
		await evento('vincular_lead', dias(4), { entidade: 'lead', entidadeId: l.id, clienteId: c.id })

		const { fatos } = await pessoa(l.id)
		expect(fatos.lead?.voltouEm).toEqual(dias(6))
		expect(fatos.vinculadoEm).toEqual(dias(4))
	})

	describe('registro e movimento', () => {
		const LEITURAS = [
			'ler_lead_aberto',
			'obter_documento',
			'abrir_arquivo_do_documento',
			'baixar_documento',
			'baixar_print_da_analise',
			'baixar_pdf_da_simulacao',
			'baixar_formulario',
			'baixar_assinado',
		]
		const montar = async () => {
			const c = await novoCliente()
			const l = await criarLead({ clienteId: c.id, createdAt: dias(50) })
			const n = await negociar(c.id)
			const p = await criarProcesso({
				negociacaoId: n.id,
				abertoPor: CORRESPONDENTE_ID,
				criadoEm: dias(12),
				atualizadoEm: dias(12),
			})
			return { c, l, n, p }
		}

		it('ler e baixar não mexem em registroEm nem no movimento; evento de SISTEMA também não', async () => {
			const { c, l, n, p } = await montar()
			for (const [entidade, entidadeId] of [
				['lead', l.id],
				['negociacao', n.id],
				['processo_caixa', p.id],
			] as const) {
				for (const acao of LEITURAS) await evento(acao, dias(1), { entidade, entidadeId, clienteId: c.id })
				await evento('sinalizar_processo_parado', dias(1), {
					entidade,
					entidadeId,
					clienteId: c.id,
					autorTipo: 'SISTEMA',
					autorId: null,
				})
			}
			const { fatos } = await pessoa(l.id)
			expect(fatos.registroEm).toEqual(dias(50))
			expect(fatos.negociacao?.movimentoEm).toEqual(dias(15))
			expect(fatos.processo?.movimentoEm).toEqual(dias(12))
		})

		it('registrar_contato mexe no registro, pelo cliente ou pelo lead sem cliente no evento', async () => {
			const { c, l } = await montar()
			await evento('registrar_contato', dias(3), { entidade: 'lead', entidadeId: l.id })
			expect((await pessoa(l.id)).fatos.registroEm).toEqual(dias(3))
			await evento('agendar_visita', dias(2), { entidade: 'visita', clienteId: c.id })
			expect((await pessoa(l.id)).fatos.registroEm).toEqual(dias(2))
		})

		it('transferir a carteira de verdade não mexe em nenhum relógio, com ou sem processo', async () => {
			const { l } = await montar()
			const c = await novoCliente()
			const semProcesso = await criarLead({ clienteId: c.id, createdAt: dias(50), updatedAt: dias(40) })
			await negociar(c.id, { createdAt: dias(12) })
			const relogios = async (id: string) => {
				const { lead, registroEm, negociacao, processo } = (await pessoa(id)).fatos
				return [lead?.atualizadoEm, registroEm, negociacao?.movimentoEm, processo?.movimentoEm]
			}
			const antes = [await relogios(l.id), await relogios(semProcesso.id)]
			expect(antes[1]).toEqual([dias(40), dias(50), dias(12), undefined])

			const movidos = await db.transaction(tx =>
				new DrizzleCarteiraDoCorretor().transferir(CORRETOR_ID, OUTRO_CORRETOR, tx),
			)

			expect(movidos).toMatchObject({ clientes: 2, negociacoes: 2 })
			expect((await pessoa(semProcesso.id)).fatos.responsavel).toEqual(OUTRO)
			expect([await relogios(l.id), await relogios(semProcesso.id)]).toEqual(antes)
		})

		it('sem processo, qualquer registro da equipe sobre a pessoa move a negociação', async () => {
			const c = await novoCliente()
			await negociar(c.id, { createdAt: dias(12) })
			expect((await pessoa(c.id)).fatos.negociacao?.movimentoEm).toEqual(dias(12))
			await evento('aprovar_documento', dias(1), { entidade: 'documento', clienteId: c.id })
			expect((await pessoa(c.id)).fatos.negociacao?.movimentoEm).toEqual(dias(1))
		})

		it('o andamento do pedido do titular não é registro sobre o atendimento', async () => {
			const { c, l } = await montar()
			await evento('iniciar_analise_do_pedido', dias(1), { entidade: 'pedido_titular', clienteId: c.id })
			expect((await pessoa(l.id)).fatos.registroEm).toEqual(dias(50))
		})

		it('evento da equipe no processo move o processo', async () => {
			const { l, p } = await montar()
			await evento('registrar_retorno', dias(5), { entidade: 'processo_caixa', entidadeId: p.id })
			expect((await pessoa(l.id)).fatos.processo?.movimentoEm).toEqual(dias(5))
		})
	})

	it('documentosFaltando é o tamanho de documentacaoQueFalta, em lote', async () => {
		const semRenda = await novoCliente()
		const naAssinatura = await novoCliente({ rendaTipo: 'FORMAL', estadoCivil: 'SOLTEIRO' })
		const n1 = await negociar(semRenda.id)
		const n2 = await negociar(naAssinatura.id)
		const anterior = await negociar(naAssinatura.id, cancelada(dias(20)))
		await criarProcesso({
			negociacaoId: n2.id,
			abertoPor: CORRESPONDENTE_ID,
			etapa: 'AGUARDANDO_ASSINATURA',
		})
		const doc = (
			tipo: 'RG_CPF' | 'COMPROVANTE_RESIDENCIA' | 'CONTRACHEQUE' | 'FGTS',
			negociacaoId: string | null,
		) => criarDocumento({ clienteId: naAssinatura.id, tipo, situacao: 'APROVADO', negociacaoId })
		await doc('RG_CPF', null)
		await doc('CONTRACHEQUE', n2.id)
		// não contam: o da negociação anterior e o devolvido
		await doc('FGTS', anterior.id)
		await criarDocumento({
			clienteId: naAssinatura.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'ilegível',
			negociacaoId: n2.id,
		})

		const faltam = [await documentacaoQueFalta(n1.id), await documentacaoQueFalta(n2.id)].map(f => f.length)
		expect(faltam).toEqual([3, 4])
		expect((await pessoa(semRenda.id)).fatos.documentosFaltando).toBe(3)
		expect((await pessoa(naAssinatura.id)).fatos.documentosFaltando).toBe(4)
	})

	describe('o mês', () => {
		it('contratos e meta batem com desempenhoDosCorretores', async () => {
			const c = await novoCliente({ nome: 'Compradora' })
			await criarLead({ clienteId: c.id, origem: 'SITE' })
			const ultimoDia = new Date('2026-09-30T23:00:00-03:00')
			const venda = await vender(c.id, ultimoDia)
			await vender((await novoCliente()).id, new Date('2026-10-01T00:00:00-03:00'))
			await vender((await novoCliente()).id, dias(2), { etapa: 'CANCELADA' })
			await vender((await novoCliente()).id, dias(2), { vendedorId: null })
			// a carteira passou a outro: a venda segue de quem vendeu
			await vender((await novoCliente()).id, dias(3), { corretorId: OUTRO_CORRETOR, vendedorId: CORRETOR_ID })
			await meta(CORRETOR_ID, 4)
			await meta(OUTRO_CORRETOR, 3)
			await meta(CORRETOR_ID, 9, '2026-10')

			const lida = await ler()
			const desempenho = await bed
				.resolve<LeiturasDoHub>(LeiturasDoHub as unknown as InjectionToken<LeiturasDoHub>)
				.desempenhoDosCorretores(MES)

			expect(lida.contratos).toHaveLength(2)
			expect(lida.contratos).toHaveLength(desempenho.totais.vendas)
			expect(lida.noMes.CONTRATO).toBe(2)
			expect(lida.contratos.every(k => k.vendedor.id === CORRETOR_ID)).toBe(true)
			expect(lida.contratos.find(k => k.id === venda.id)).toEqual({
				id: venda.id,
				nome: 'Compradora',
				origem: { canal: 'SITE', campanha: null, anuncio: null, link: null },
				vendedor: CORRETOR,
				assinadoEm: ultimoDia,
			})
			expect(lida.meta).toBe(7)
			expect(lida.meta).toBe(desempenho.totais.meta)
		})

		it('a meta é a do corretor filtrado, e nula com filtro de canal ou sem meta no mês', async () => {
			expect((await ler()).meta).toBeNull()
			await meta(CORRETOR_ID, 4)
			expect((await ler({ corretor: CORRETOR_ID })).meta).toBe(4)
			expect((await ler({ corretor: OUTRO_CORRETOR })).meta).toBeNull()
			expect((await ler({ canal: 'SITE' })).meta).toBeNull()
			expect((await ler({ canal: 'SEM_ORIGEM', corretor: CORRETOR_ID })).meta).toBeNull()
		})

		it('noMes conta cada coluna pela data dela, com os filtros de corretor e de canal', async () => {
			const fora = new Date('2026-08-31T23:59:00-03:00')
			// do corretor, pelo site: chegou no mês, dois aceites do mesmo lead, visita e processo
			const c = await novoCliente()
			const l = await criarLead({ clienteId: c.id, origem: 'SITE', createdAt: dias(10) })
			await enviar(l.id, { aceitaEm: minutos(19) })
			await enviar(l.id, { aceitaEm: minutos(18) })
			await visitar(c.id, { inicioEm: dias(1), estado: 'REALIZADA' })
			await visitar(c.id, { inicioEm: dias(1), estado: 'CANCELADA' })
			await visitar(c.id, { inicioEm: fora, estado: 'NAO_COMPARECEU' })
			const n = await negociar(c.id)
			await criarProcesso({ negociacaoId: n.id, abertoPor: CORRESPONDENTE_ID, criadoEm: dias(5) })
			// do outro, sem lead: visita, processo e venda; e um lead da captura, dele e sem origem
			const o = await novoCliente({ corretorId: OUTRO_CORRETOR })
			await visitar(o.id, { inicioEm: dias(-3), corretorId: OUTRO_CORRETOR })
			const no = await negociar(o.id, { corretorId: OUTRO_CORRETOR })
			await criarProcesso({ negociacaoId: no.id, abertoPor: CORRESPONDENTE_ID, criadoEm: dias(4) })
			await vender(o.id, dias(2), { corretorId: OUTRO_CORRETOR })
			const captura = await criarLeadDaCaptura({ responsavelId: OUTRO_CORRETOR, createdAt: dias(2) })
			await enviar(captura.id, { corretorId: OUTRO_CORRETOR, aceitaEm: minutos(18) })
			// fora do mês, e um envio que ninguém aceitou
			const antigo = await criarLeadDaCaptura({ createdAt: fora })
			await enviar(antigo.id)

			const do1 = { TRIAGEM: 1, CORRETOR: 1, VISITA: 1, CREDITO: 1, CONTRATO: 0 }
			const do2 = { TRIAGEM: 1, CORRETOR: 1, VISITA: 1, CREDITO: 1, CONTRATO: 1 }
			expect((await ler()).noMes).toEqual({ TRIAGEM: 2, CORRETOR: 2, VISITA: 2, CREDITO: 2, CONTRATO: 1 })
			expect((await ler({ corretor: CORRETOR_ID })).noMes).toEqual(do1)
			expect((await ler({ corretor: OUTRO_CORRETOR })).noMes).toEqual(do2)
			expect((await ler({ canal: 'SITE' })).noMes).toEqual(do1)
			expect((await ler({ canal: 'SEM_ORIGEM' })).noMes).toEqual(do2)
			expect((await ler({ canal: 'SITE', corretor: OUTRO_CORRETOR })).noMes).toEqual({
				TRIAGEM: 0,
				CORRETOR: 0,
				VISITA: 0,
				CREDITO: 0,
				CONTRATO: 0,
			})
		})

		it('pessoas e contratos vêm sem filtro', async () => {
			const l = await criarLeadDaCaptura({ origem: 'SITE' })
			await vender((await novoCliente()).id, dias(2))
			const lida = await ler({ corretor: OUTRO_CORRETOR, canal: 'INDICACAO' })
			expect(lida.pessoas.map(p => p.id)).toEqual([l.id])
			expect(lida.contratos).toHaveLength(1)
		})
	})

	it('corretores: os ativos, a gerente responsável por alguém e quem vendeu no mês', async () => {
		expect((await ler()).corretores).toEqual([CORRETOR, OUTRO])
		const gerente = { id: ADMIN_ID, nome: 'Admin Geral de Teste' }
		await vender((await novoCliente()).id, dias(2), { vendedorId: ADMIN_ID })
		expect((await ler()).corretores).toEqual([gerente, CORRETOR, OUTRO])
		expect((await ler({}, '2026-08')).corretores).toEqual([CORRETOR, OUTRO])
		await criarLeadDaCaptura({ responsavelId: ADMIN_ID })
		expect((await ler({}, '2026-08')).corretores).toEqual([gerente, CORRETOR, OUTRO])
	})

	it('corretores: também quem recebeu um envio que espera o aceite, e só enquanto espera', async () => {
		const l = await criarLeadDaCaptura()
		await enviar(l.id, { corretorId: ADMIN_ID, expiraEm: minutos(1) })
		expect((await ler()).corretores).toEqual([CORRETOR, OUTRO])
		await enviar(l.id, { corretorId: ADMIN_ID, expiraEm: minutos(-5) })
		expect((await ler()).corretores.map(c => c.id)).toEqual([ADMIN_ID, CORRETOR_ID, OUTRO_CORRETOR])
	})

	it('os prazos são os vigentes, e a leitura não leva CPF, telefone nem renda', async () => {
		const c = await novoCliente({ cpf: '52998224725', telefone: '83911112222', rendaTipo: 'INFORMAL' })
		await criarLead({ clienteId: c.id })
		const captura = await criarLeadDaCaptura({ telefone: '83933334444' })
		await vender(c.id, dias(2))
		const lida = await ler()
		expect(lida.prazos).toMatchObject({
			leadSemContatoDias: 2,
			clienteSemContatoDias: 7,
			processoParadoDias: 10,
		})
		const texto = JSON.stringify(lida)
		for (const dado of ['52998224725', '83911112222', captura.telefone as string, 'INFORMAL'])
			expect(texto).not.toContain(dado)
	})

	it('agendar uma visita leva a pessoa de Corretor a Visita', async () => {
		const c = await novoCliente()
		await criarLead({ clienteId: c.id, createdAt: dias(1), updatedAt: dias(1) })
		const colunaDe = async () => {
			const { pessoas, contratos, prazos, duda } = await ler()
			const quantos = { DUDA: 3, TRIAGEM: 3, CORRETOR: 3, VISITA: 3, CREDITO: 3, CONTRATO: 3 }
			const { colunas } = montarEsteira({
				pessoas,
				contratos,
				prazos,
				duda,
				filtro: {},
				quantos,
				agora: AGORA,
			})
			return Object.entries(colunas).flatMap(([nome, { agora }]) => (agora ? [nome] : []))
		}
		expect(await colunaDe()).toEqual(['CORRETOR'])
		await visitar(c.id, { inicioEm: dias(-1) })
		expect(await colunaDe()).toEqual(['VISITA'])
	})
})
