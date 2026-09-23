import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DISPOSITIVO_REGISTRY } from '@dispositivo/registry'
import { DispositivoRepository } from '@dispositivo/repositories'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { db } from '@shared/db/drizzle'
import { interesse, visita, visitaLembrete } from '@shared/db/drizzle/schema'
import { type MockPushProvider, PushProvider } from '@shared/push'
import { SHARED_REGISTRY } from '@shared/registry'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	eventosDe,
	semearCliente,
	semearEquipeCompleta,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { LembreteRepository } from '@visita/repositories'
import { eq } from 'drizzle-orm'
import { RodarLembretes } from './RodarLembretes'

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

const sistema = { sistema: true as const }

describe('lembretes de visita', () => {
	let bed: TestBed
	let rodar: RodarLembretes
	let push: MockPushProvider
	let dispositivos: DispositivoRepository
	let lembretes: LembreteRepository
	let unidadeId: string

	/** Uma visita com um aviso na fila, vencido há `atraso` horas. */
	const filaCom = async (
		tipo: 'LEMBRETE_24H' | 'LEMBRETE_2H' | 'CONFIRMACAO' | 'AVISO_CANCELAMENTO',
		atraso: number,
		visitaEm: { estado?: 'AGENDADA' | 'REALIZADA' | 'CANCELADA'; motivo?: string } = {},
	) => {
		const interesseId = randomUUID()
		await db.insert(interesse).values({ id: interesseId, clienteId: CLIENTE_ID, unidadeId })

		const visitaId = randomUUID()
		await db.insert(visita).values({
			id: visitaId,
			interesseId,
			clienteId: CLIENTE_ID,
			unidadeId,
			corretorId: CORRETOR_ID,
			inicioEm: new Date(AGORA.getTime() + 24 * HORA),
			fimEm: new Date(AGORA.getTime() + 25 * HORA),
			local: 'Portaria do empreendimento',
			estado: visitaEm.estado ?? 'AGENDADA',
			motivoEncerramento: visitaEm.motivo ?? null,
			encerradaEm: visitaEm.estado && visitaEm.estado !== 'AGENDADA' ? AGORA : null,
		})

		const [lembrete] = await db
			.insert(visitaLembrete)
			.values({ visitaId, tipo, enviarEm: horasAntes(atraso) })
			.returning()

		return { visitaId, lembreteId: lembrete?.id as string }
	}

	const estadoDo = async (id: string) =>
		(await db.select().from(visitaLembrete).where(eq(visitaLembrete.id, id))).at(0)

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				DISPOSITIVO_REGISTRY,
				VISITA_REGISTRY,
				INSTANCE_REGISTRY,
				RELOGIO_FIXO,
			],
			tables: TABELAS,
		})
		rodar = bed.resolve(RodarLembretes)
		push = bed.resolve(PushProvider) as MockPushProvider
		dispositivos = bed.resolve(DispositivoRepository)
		lembretes = bed.resolve(LembreteRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		push.enviados.length = 0
		push.mortos.clear()
		push.falham.clear()
		await semearEquipeCompleta()
		await semearCliente()
		unidadeId = await semearUnidade(randomUUID())
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('entrega o aviso vencido nos aparelhos do cliente e fecha a linha', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		const { lembreteId } = await filaCom('LEMBRETE_24H', 1)

		const saida = await rodar.execute({}, sistema)

		expect(saida.enviados).toBe(1)
		expect(push.enviados).toHaveLength(1)
		expect(push.enviados[0]?.titulo).toBe('Sua visita é amanhã')

		const linha = await estadoDo(lembreteId)
		expect(linha?.estado).toBe('ENVIADO')
		expect(linha?.enviadoEm).not.toBeNull()
	})

	it('manda para cada aparelho do mesmo cliente', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		await dispositivos.registrar(CLIENTE_ID, 'token-b', 'IOS')
		await filaCom('LEMBRETE_2H', 1)

		await rodar.execute({}, sistema)

		expect(push.enviados.map(e => e.token).sort()).toEqual(['token-a', 'token-b'])
	})

	it('não toca no aviso que ainda não venceu', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		const { lembreteId } = await filaCom('LEMBRETE_24H', -2)

		const saida = await rodar.execute({}, sistema)

		expect(saida.enviados).toBe(0)
		expect(push.enviados).toHaveLength(0)
		expect((await estadoDo(lembreteId))?.estado).toBe('PENDENTE')
	})

	/**
	 * O caso de todo mundo hoje: sem `packages/app`, ninguém registrou aparelho. A linha fecha
	 * mesmo assim, senão a fila cresce para sempre com avisos que não têm para onde ir.
	 */
	it('cliente sem aparelho fecha a linha, com aparelhos zero na auditoria', async () => {
		const { lembreteId } = await filaCom('LEMBRETE_24H', 1)

		const saida = await rodar.execute({}, sistema)

		expect(saida.enviados).toBe(1)
		expect(push.enviados).toHaveLength(0)
		expect((await estadoDo(lembreteId))?.estado).toBe('ENVIADO')

		const [evento] = await eventosDe('enviar_lembrete_de_visita')
		expect(evento?.dados).toMatchObject({ aparelhos: 0, entregues: 0, atrasado: false })
	})

	it('token morto some do banco, e a linha fecha porque não havia mais destino', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-morto', 'ANDROID')
		push.mortos.add('token-morto')
		const { lembreteId } = await filaCom('LEMBRETE_24H', 1)

		await rodar.execute({}, sistema)

		expect(await dispositivos.doCliente(CLIENTE_ID)).toHaveLength(0)
		expect((await estadoDo(lembreteId))?.estado).toBe('ENVIADO')
	})

	it('falha temporária devolve a linha para a fila', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		push.falham.add('token-a')
		const { lembreteId } = await filaCom('LEMBRETE_24H', 1)

		const saida = await rodar.execute({}, sistema)

		expect(saida.enviados).toBe(0)
		expect(saida.falhas).toBe(1)

		const linha = await estadoDo(lembreteId)
		expect(linha?.estado).toBe('PENDENTE')
		expect(linha?.enviadoEm).toBeNull()
		expect(linha?.reivindicadoEm).toBeNull()
	})

	/**
	 * A reivindicação antes do envio é o que impede isto. Marcando depois, as duas execuções
	 * teriam mandado a mesma mensagem antes de qualquer uma fechar a linha.
	 */
	it('duas execuções ao mesmo tempo entregam uma vez só', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		await filaCom('LEMBRETE_24H', 1)

		const [uma, outra] = await Promise.all([rodar.execute({}, sistema), rodar.execute({}, sistema)])

		expect(uma.enviados + outra.enviados).toBe(1)
		expect(push.enviados).toHaveLength(1)

		/**
		 * Quem perde a corrida sai por `pulados` ou nem chega a listar o candidato, dependendo de
		 * quando cada consulta rodou — as duas saídas são legítimas. O que não pode acontecer é
		 * virar `falhas`: era o que ocorria quando a reivindicação morava dentro do usecase
		 * auditado, porque sair sem gravar evento estoura `AUDITORIA_NAO_REGISTRADA`.
		 */
		expect(uma.falhas + outra.falhas).toBe(0)
	})

	/**
	 * O caso que o estado de trabalho existe para cobrir: o processo tomou a linha e morreu antes
	 * de enviar. Sem retomada, o aviso ficaria fechado sem nunca ter saído.
	 */
	it('retoma o aviso que alguém tomou e não concluiu', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		const { lembreteId } = await filaCom('LEMBRETE_24H', 1)
		await db
			.update(visitaLembrete)
			.set({ estado: 'ENVIANDO', reivindicadoEm: horasAntes(1) })
			.where(eq(visitaLembrete.id, lembreteId))

		const saida = await rodar.execute({}, sistema)

		expect(saida.enviados).toBe(1)
		expect(push.enviados).toHaveLength(1)
		expect((await estadoDo(lembreteId))?.estado).toBe('ENVIADO')
	})

	it('não retoma o que outra execução acabou de tomar', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		const { lembreteId } = await filaCom('LEMBRETE_24H', 1)
		await db
			.update(visitaLembrete)
			.set({ estado: 'ENVIANDO', reivindicadoEm: new Date(AGORA.getTime() - 60_000) })
			.where(eq(visitaLembrete.id, lembreteId))

		const saida = await rodar.execute({}, sistema)

		expect(saida.enviados).toBe(0)
		expect(push.enviados).toHaveLength(0)
		expect((await estadoDo(lembreteId))?.estado).toBe('ENVIANDO')
	})

	/**
	 * A listagem é um retrato. `RegistrarDesfecho` pode encerrar a visita depois dela, e deixa o
	 * lembrete `PENDENTE` de propósito — por isso a reivindicação confere a visita de novo, na
	 * mesma escrita. Conferir só o estado da linha mandaria "sua visita é amanhã" para quem já
	 * visitou.
	 */
	it('não reivindica aviso de visita encerrada depois da listagem', async () => {
		const { lembreteId, visitaId } = await filaCom('LEMBRETE_24H', 1)
		await db.update(visita).set({ estado: 'REALIZADA' }).where(eq(visita.id, visitaId))

		const tomou = await lembretes.reivindicar(lembreteId, AGORA, horasAntes(1))

		expect(tomou).toBe(false)
		expect((await estadoDo(lembreteId))?.estado).toBe('PENDENTE')
	})

	it('visita já realizada não gera aviso', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		const { lembreteId } = await filaCom('LEMBRETE_2H', 1, { estado: 'REALIZADA' })

		const saida = await rodar.execute({}, sistema)

		expect(saida.enviados).toBe(0)
		expect(push.enviados).toHaveLength(0)
		expect((await estadoDo(lembreteId))?.estado).toBe('PENDENTE')
	})

	/** O aviso de cancelamento é a exceção: existe justamente para a visita cancelada. */
	it('o aviso de cancelamento sai, e leva o motivo que a equipe escreveu', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		await filaCom('AVISO_CANCELAMENTO', 1, {
			estado: 'CANCELADA',
			motivo: 'O proprietário pediu para remarcar.',
		})

		await rodar.execute({}, sistema)

		expect(push.enviados).toHaveLength(1)
		expect(push.enviados[0]?.corpo).toContain('O proprietário pediu para remarcar.')
	})

	/** "Sua visita é daqui a pouco" chegando meio dia depois informa errado. */
	it('aviso vencido há tempo demais fecha sem enviar', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		const { lembreteId } = await filaCom('LEMBRETE_2H', 12)

		await rodar.execute({}, sistema)

		expect(push.enviados).toHaveLength(0)
		expect((await estadoDo(lembreteId))?.estado).toBe('ENVIADO')

		const [evento] = await eventosDe('enviar_lembrete_de_visita')
		expect(evento?.dados).toMatchObject({ atrasado: true, entregues: 0 })
	})

	it('aviso cancelado não sai, mesmo vencido', async () => {
		await dispositivos.registrar(CLIENTE_ID, 'token-a', 'ANDROID')
		const { lembreteId } = await filaCom('LEMBRETE_24H', 1)
		await db.update(visitaLembrete).set({ estado: 'CANCELADO' }).where(eq(visitaLembrete.id, lembreteId))

		const saida = await rodar.execute({}, sistema)

		expect(saida.enviados).toBe(0)
		expect(push.enviados).toHaveLength(0)
	})
})
