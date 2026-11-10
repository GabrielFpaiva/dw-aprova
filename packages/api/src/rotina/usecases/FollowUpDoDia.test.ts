import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { FollowUp } from '@followup/entities'
import { DesfechoDoContato, MotivoDoFollowUp } from '@followup/enums'
import { FollowUpRepository } from '@followup/repositories'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY as IDENTIDADE_REGISTRY } from '@identidade/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { Candidatos } from '@rotina/repositories'
import { db } from '@shared/db/drizzle'
import { cliente, notificacao, preferenciaNotificacao, usuario } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarEvento,
	criarLead,
	criarProcesso,
	criarProcessoCompleto,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { eq } from 'drizzle-orm'
import { AvisarFollowUpDoDia } from './AvisarFollowUpDoDia'
import { RodarRotinaDiaria } from './RodarRotinaDiaria'

/** As 8 h de 30/10 em Fortaleza. */
let agora = new Date('2026-10-30T11:00:00.000Z')
class RelogioFixo extends Relogio {
	agora(): Date {
		return agora
	}
}
const RELOGIO_FIXO: InstanceRegistry = {
	mock: [{ token: Relogio, instance: RelogioFixo }],
	integration: [{ token: Relogio, instance: RelogioFixo }],
	real: [{ token: Relogio, instance: RelogioFixo }],
}
const sistema = { sistema: true as const }

/**
 * O `created_at` da negociação e o `criado_em` do processo são do relógio real quando o teste não os
 * passa: sem recuar, nascem depois do follow-up do teste e o retomam.
 */
const ANTES_DO_FOLLOW_UP = { createdAt: new Date('2026-09-01T12:00:00.000Z') }
const PROCESSO_ANTES = { criadoEm: new Date('2026-09-01T12:00:00.000Z') }
/**
 * O cliente também (task 99): o "sem contato" conta desde o `created_at` dele. Com o do relógio real, a
 * partir de 13/10 ele caía dentro do prazo antes do 20/10 fixo do teste, e o cliente deixava de ser "sem
 * contato" — o teste do follow-up passava a afirmar o 0 de graça.
 */
const CLIENTE_ANTES = new Date('2026-09-01T12:00:00.000Z')

/** Nasce em 30/09: vence em 30/10. */
const CRIADO = new Date('2026-09-30T15:00:00.000Z')

describe('rotina · o follow-up do dia (task 71)', () => {
	let bed: TestBed
	let email: MockEmailProvider
	let cenario: Awaited<ReturnType<typeof criarProcessoCompleto>>

	const repo = () => bed.resolve<FollowUpRepository>(FollowUpRepository)
	const diaria = () => bed.resolve<RodarRotinaDiaria>(RodarRotinaDiaria).execute({}, sistema)
	const avisos = () => db.select().from(notificacao).where(eq(notificacao.tipo, 'FOLLOW_UP'))
	const agendar = async (motivo = MotivoDoFollowUp.CREDITO_RECUSADO) => {
		const f = FollowUp.agendar(
			{ clienteId: cenario.c.id, negociacaoId: cenario.n.id, processoId: cenario.p.id, motivo },
			CRIADO,
		)
		await repo().salvar(f)
		return f
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				TITULAR_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				DOCUMENTO_REGISTRY,
				IDENTIDADE_REGISTRY,
				INSTANCE_REGISTRY,
				RELOGIO_FIXO,
			],
			tables: TABELAS,
		})
		email = bed.resolve<MockEmailProvider>(EmailProvider)
	})
	beforeEach(async () => {
		agora = new Date('2026-10-30T11:00:00.000Z')
		await bed.reset()
		email.enviados.length = 0
		await semearEquipeCompleta()
		cenario = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
			cliente: 'Jéssica Oliveira',
			clienteCriadoEm: CLIENTE_ANTES,
			negociacao: ANTES_DO_FOLLOW_UP,
			processo: {
				etapa: 'CREDITO_NAO_APROVADO',
				criadoEm: new Date('2026-09-01T12:00:00.000Z'),
				encerradoEm: new Date('2026-09-30T12:00:00.000Z'),
			},
		})
	})
	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('no dia, avisa o corretor uma vez, e leva à lista de follow-ups', async () => {
		const f = await agendar()

		expect((await diaria()).followUpsAvisados).toBe(1)
		const [aviso] = await avisos()
		expect(aviso).toMatchObject({
			destinatarioId: CORRETOR_ID,
			titulo: 'Follow-up de hoje',
			descricao: 'Jéssica Oliveira · crédito recusado · fale com o cliente',
			entidade: 'follow_up',
			entidadeId: f.id.value,
			clienteId: cenario.c.id,
		})
		expect(email.enviados.map(e => e.html).join()).toContain('/dwhub/follow-ups')
		expect((await eventosDe('avisar_follow_up_do_dia'))[0]?.dados).toEqual({
			proximoContatoEm: '2026-10-30',
			motivo: 'CREDITO_RECUSADO',
			corretorId: CORRETOR_ID,
			atrasado: false,
		})

		expect((await diaria()).followUpsAvisados).toBe(0)
		agora = new Date('2026-10-31T11:00:00.000Z')
		expect((await diaria()).followUpsAvisados).toBe(0)
		expect(await avisos()).toHaveLength(1)
	})

	it('o cliente em follow-up não é "cliente sem contato": o follow-up adiou o contato para a data dele', async () => {
		// a negociação segue viva no crédito recusado, e ninguém da equipe registrou nada há 30 dias
		agora = new Date('2026-10-20T11:00:00.000Z')
		const semFollowUp = await diaria()
		expect(semFollowUp.clientesSemContato).toBe(1)

		await bed.reset()
		await semearEquipeCompleta()
		cenario = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
			clienteCriadoEm: CLIENTE_ANTES,
			negociacao: ANTES_DO_FOLLOW_UP,
			processo: PROCESSO_ANTES,
		})
		await agendar()
		expect((await diaria()).clientesSemContato).toBe(0)
	})

	it('antes do dia não avisa; o que a rotina perdeu sai depois, como atrasado', async () => {
		const f = FollowUp.agendar(
			{
				clienteId: cenario.c.id,
				negociacaoId: cenario.n.id,
				processoId: null,
				motivo: MotivoDoFollowUp.DESISTENCIA_PELA_PARCELA,
			},
			CRIADO,
		)
		await repo().salvar(f)

		agora = new Date('2026-10-29T11:00:00.000Z')
		expect((await diaria()).followUpsAvisados).toBe(0)

		agora = new Date('2026-11-02T11:00:00.000Z')
		expect((await diaria()).followUpsAvisados).toBe(1)
		expect((await avisos())[0]).toMatchObject({
			titulo: 'Follow-up atrasado desde 30/10',
			descricao: 'Jéssica Oliveira · desistiu pela parcela · fale com o cliente',
		})
	})

	it('o contato registrado agenda a data nova, e a rotina avisa de novo nela', async () => {
		const f = await agendar()
		await diaria()
		const lido = (await repo().findById(f.id.value)) as FollowUp
		lido.registrarContato(DesfechoDoContato.PROXIMO, agora)
		await repo().salvar(lido)

		agora = new Date('2026-11-29T11:00:00.000Z')
		expect((await diaria()).followUpsAvisados).toBe(1)
		expect(await avisos()).toHaveLength(2)
	})

	it('o retomado e o encerrado não avisam', async () => {
		const f = await agendar()
		await criarProcesso({
			negociacaoId: cenario.n.id,
			abertoPor: CORRETOR_ID,
			criadoEm: new Date('2026-10-10T12:00:00.000Z'),
		})
		expect((await diaria()).followUpsAvisados).toBe(0)
		// O candidato que virou retomado entre a consulta e a trava é pulado, não gravado.
		expect(
			(
				await erroDe(
					bed.resolve<AvisarFollowUpDoDia>(AvisarFollowUpDoDia).execute({ followUpId: f.id.value }, sistema),
				)
			).code,
		).toBe('JA_SINALIZADO')
		expect(await avisos()).toHaveLength(0)
	})

	it('vai ao corretor de origem; sem corretor ativo, aos Gerentes', async () => {
		await criarLead({ clienteId: cenario.c.id, corretorOrigemId: OUTRO_CORRETOR })
		await agendar()
		await diaria()
		expect((await avisos()).map(a => a.destinatarioId)).toEqual([OUTRO_CORRETOR])

		await bed.reset()
		await semearEquipeCompleta()
		cenario = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
			clienteCriadoEm: CLIENTE_ANTES,
			negociacao: ANTES_DO_FOLLOW_UP,
			processo: PROCESSO_ANTES,
		})
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
		await agendar()
		await diaria()
		expect((await avisos()).map(a => a.destinatarioId)).toEqual([ADMIN_ID])
		expect((await eventosDe('avisar_follow_up_do_dia'))[0]?.dados.corretorId).toBeNull()
	})

	/** Task 118, passo 3 (C-5, D-4): o follow-up do cliente da gerente avisa só a ela, e não todos os Gerentes. */
	it('vai à gerente dona do cliente, e não às outras gerentes', async () => {
		await db.update(usuario).set({ papel: 'GERENTE' }).where(eq(usuario.id, OUTRO_CORRETOR))
		await db.update(cliente).set({ corretorId: ADMIN_ID }).where(eq(cliente.id, cenario.c.id))
		await agendar()
		await diaria()
		expect((await avisos()).map(a => a.destinatarioId)).toEqual([ADMIN_ID])
		expect((await eventosDe('avisar_follow_up_do_dia'))[0]?.dados.corretorId).toBe(ADMIN_ID)
	})

	it('quem escolheu o resumo diário recebe o follow-up no resumo da mesma rodada; quem desligou, não', async () => {
		await db.insert(preferenciaNotificacao).values({ usuarioId: CORRETOR_ID, frequencia: 'RESUMO_DIARIO' })
		await agendar()

		const saida = await diaria()

		expect(saida.resumos).toBe(1)
		const doCorretor = email.enviados.filter(e => e.para === 'corretor@dwimoveisjp.com.br')
		expect(doCorretor.map(e => e.assunto)).toEqual(['DW Hub · Resumo do dia'])
		expect(doCorretor[0]?.html).toContain('Follow-up de hoje')

		await bed.reset()
		email.enviados.length = 0
		await semearEquipeCompleta()
		cenario = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
			clienteCriadoEm: CLIENTE_ANTES,
			negociacao: ANTES_DO_FOLLOW_UP,
			processo: PROCESSO_ANTES,
		})
		await db.insert(preferenciaNotificacao).values({ usuarioId: CORRETOR_ID, tiposSemEmail: ['FOLLOW_UP'] })
		await agendar()
		await diaria()
		expect((await avisos())[0]?.email).toBe('DESLIGADO')
		expect(email.enviados.filter(e => e.assunto.includes('Follow-up'))).toHaveLength(0)
	})

	/**
	 * Review da #191: a leitura dos follow-ups do dia ficava fora do `tentar`. Um erro nela derrubava a
	 * rodada inteira, e quem escolheu o resumo diário ficava sem ele.
	 */
	it('a leitura dos follow-ups do dia que falha conta como falha, e o resumo diário sai do mesmo jeito', async () => {
		// as falhas de uma rodada sem a leitura quebrada (o storage da varredura pode faltar no ambiente)
		const { falhas: falhasSemAQuebra } = await diaria()
		await db.insert(preferenciaNotificacao).values({ usuarioId: CORRETOR_ID, frequencia: 'RESUMO_DIARIO' })
		const evento = await criarEvento({ acao: 'teste' })
		await db.insert(notificacao).values({
			id: crypto.randomUUID(),
			destinatarioId: CORRETOR_ID,
			tipo: 'FOLLOW_UP',
			titulo: 'Aviso que espera o resumo',
			descricao: 'de ontem',
			entidade: 'teste',
			entidadeId: crypto.randomUUID(),
			eventoAuditoriaId: evento.id,
			email: 'AGUARDANDO_RESUMO',
		})
		const candidatos = bed.resolve<Candidatos>(Candidatos)
		const ler = candidatos.followUpsDoDia
		candidatos.followUpsDoDia = async () => {
			throw new Error('conexão caída')
		}
		try {
			const saida = await diaria()

			expect(saida.falhas).toBe(falhasSemAQuebra + 1)
			expect(saida.followUpsAvisados).toBe(0)
			expect(saida.resumos).toBe(1)
			expect(email.enviados.map(e => e.assunto)).toContain('DW Hub · Resumo do dia')
		} finally {
			candidatos.followUpsDoDia = ler
		}
	})
})
