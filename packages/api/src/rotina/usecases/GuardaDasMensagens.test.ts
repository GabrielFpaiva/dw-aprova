import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal } from '@atendimento/enums'
import { INSTANCE_REGISTRY as ATENDIMENTO_REGISTRY } from '@atendimento/registry'
import { ConversaRepository, MensagemRepository } from '@atendimento/repositories'
import { ApagarMensagensAntigas, ReceberMensagem } from '@atendimento/usecases'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { Candidatos } from '@rotina/repositories'
import { db } from '@shared/db/drizzle'
import { lead as leadTable, mensagem } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import type { InstanceRegistry } from '@shared/types/Registry'
import { criarLeadDaCaptura, eventosDe, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { sql } from 'drizzle-orm'
import { RodarRotinaDiaria } from './RodarRotinaDiaria'

const AGORA = new Date('2027-12-04T11:00:00Z')
const UM_ANO_ANTES = new Date('2026-12-04T11:00:00Z')
const sistema = { sistema: true as const }

class RelogioFixo extends Relogio {
	agora(): Date {
		return AGORA
	}
}
const FIXOS: InstanceRegistry = {
	mock: [],
	integration: [{ token: Relogio, instance: RelogioFixo }],
	real: [],
}

/** Alguém do banco esperando uma trava: a corrida chegou aonde o teste quer. */
const alguemEsperandoTrava = async (timeoutMs = 3000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(resolve => setTimeout(resolve, 25))
	}
	return false
}

describe('rotina diária · mensagens da Duda com mais de 12 meses (D-9)', () => {
	let bed: TestBed
	let diaria: RodarRotinaDiaria
	let conversas: ConversaRepository
	let mensagens: MensagemRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				TITULAR_REGISTRY,
				CLIENTE_REGISTRY,
				DOCUMENTO_REGISTRY,
				ATENDIMENTO_REGISTRY,
				INSTANCE_REGISTRY,
				FIXOS,
			],
			tables: TABELAS,
		})
		diaria = bed.resolve(RodarRotinaDiaria)
		conversas = bed.resolve<ConversaRepository>(ConversaRepository)
		mensagens = bed.resolve<MensagemRepository>(MensagemRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const conversaCom = async (...mensagensEm: [texto: string, em: Date][]) => {
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: `1784-${crypto.randomUUID()}` })
		conversa.qualificar({ nome: 'Carla' })
		await conversas.save(conversa)
		for (const [texto, em] of mensagensEm) {
			await mensagens.registrar(
				Mensagem.criar({ conversaId: conversa.id.value, autor: AutorMensagem.PESSOA, texto, em }),
			)
		}
		return conversa.id.value
	}
	const textos = async () => (await db.select().from(mensagem)).map(m => m.texto).sort()

	it('apaga só as que passaram de 12 meses, e audita por conversa, sem o texto', async () => {
		const antiga = await conversaCom(
			['velha 1', new Date('2026-01-10T10:00:00Z')],
			['velha 2', new Date(UM_ANO_ANTES.getTime() - 1)],
			['no limite', UM_ANO_ANTES],
			['nova', new Date('2027-12-01T10:00:00Z')],
		)
		await conversaCom(['de outra pessoa', new Date('2027-11-01T10:00:00Z')])

		const saida = await diaria.execute({}, sistema)

		expect(saida.mensagensApagadas).toBe(2)
		expect(saida.falhas).toBe(0)
		expect(await textos()).toEqual(['de outra pessoa', 'no limite', 'nova'])
		const eventos = await eventosDe('apagar_mensagens_antigas')
		expect(eventos.map(e => [e.entidadeId, e.dados])).toEqual([
			[antiga, { apagadas: 2, antesDe: UM_ANO_ANTES.toISOString() }],
		])
	})

	it('quando a última mensagem sai, a conversa inteira sai junto, e o lead fica (D-32)', async () => {
		const lead = await criarLeadDaCaptura({ nome: 'Carla', observacao: 'Renda R$ 2.800.' })
		const id = await conversaCom(['velha', new Date('2026-01-10T10:00:00Z')])
		const conversa = await conversas.findById(id)
		if (!conversa) throw new Error('sem conversa')
		conversa.chamouPessoa(new Date('2026-01-10T10:00:00Z'))
		conversa.leadDaPassagem(lead.id)
		await conversas.save(conversa)
		const comNova = await conversaCom(['velha', new Date('2026-01-10T10:00:00Z')], ['nova', AGORA])

		const saida = await diaria.execute({}, sistema)

		expect([saida.mensagensApagadas, saida.conversasApagadas, saida.falhas]).toEqual([2, 1, 0])
		expect(await conversas.findById(id)).toBeNull()
		expect((await conversas.findById(comNova))?.qualificacao.nome).toBe('Carla')
		expect((await db.select().from(leadTable)).map(l => l.observacao)).toEqual(['Renda R$ 2.800.'])
		const eventos = await eventosDe('apagar_mensagens_antigas')
		expect(Object.fromEntries(eventos.map(e => [e.entidadeId, e.dados]))).toEqual({
			[id]: { apagadas: 1, antesDe: UM_ANO_ANTES.toISOString(), conversaApagada: true },
			[comNova]: { apagadas: 1, antesDe: UM_ANO_ANTES.toISOString() },
		})
	})

	describe('mensagem nova chegando durante a rotina', () => {
		const receber = (contato: string) =>
			bed
				.resolve<ReceberMensagem>(ReceberMensagem)
				.execute({ contato, mid: crypto.randomUUID(), texto: 'voltei', em: AGORA, eco: false, anuncio: null })
		const contatoDe = async (id: string) => (await conversas.findById(id))?.contato ?? ''

		it('a mensagem entra primeiro: a rotina espera, vê que sobrou uma e não apaga a conversa', async () => {
			const id = await conversaCom(['velha', new Date('2026-01-10T10:00:00Z')])
			let liberar = () => {}
			const segurando = new Promise<void>(resolve => {
				liberar = resolve
			})
			// o webhook no meio: travou a conversa, gravou a mensagem e ainda não confirmou
			const webhook = db.transaction(async tx => {
				const travada = await conversas.findByContatoForUpdate(Canal.INSTAGRAM, await contatoDe(id), tx)
				if (!travada) throw new Error('sem conversa')
				await mensagens.registrar(
					Mensagem.criar({ conversaId: id, autor: AutorMensagem.PESSOA, texto: 'nova', em: AGORA }),
					tx,
				)
				await segurando
			})
			const rotina = diaria.execute({}, sistema)
			const esperou = await alguemEsperandoTrava()
			liberar()
			await webhook

			expect(await rotina).toMatchObject({ mensagensApagadas: 1, conversasApagadas: 0, falhas: 0 })
			expect(esperou).toBe(true)
			expect((await conversas.findById(id))?.qualificacao.nome).toBe('Carla')
			expect(await textos()).toEqual(['nova'])
		})

		it('a rotina apaga primeiro: o webhook espera e abre outra conversa, sem perder a mensagem', async () => {
			const id = await conversaCom(['velha', new Date('2026-01-10T10:00:00Z')])
			const contato = await contatoDe(id)
			let liberar = () => {}
			const segurando = new Promise<void>(resolve => {
				liberar = resolve
			})
			const apagando = db.transaction(async tx => {
				await conversas.findByContatoForUpdate(Canal.INSTAGRAM, contato, tx)
				await segurando
				await conversas.apagar(id, tx)
			})
			const webhook = receber(contato)
			const esperou = await alguemEsperandoTrava()
			liberar()
			await apagando
			const { conversaId } = await webhook

			expect(esperou).toBe(true)
			expect(conversaId).not.toBe(id)
			expect((await conversas.findById(conversaId))?.qualificacao.nome).toBeNull()
			expect(await textos()).toEqual(['voltei'])
		})
	})

	it('rodar de novo não apaga nem audita nada', async () => {
		await conversaCom(['velha', new Date('2026-01-10T10:00:00Z')])
		await diaria.execute({}, sistema)
		const segunda = await diaria.execute({}, sistema)
		expect([segunda.mensagensApagadas, segunda.falhas, segunda.pulados]).toEqual([0, 0, 0])
		expect(await eventosDe('apagar_mensagens_antigas')).toHaveLength(1)
	})

	it('outra execução apagou antes: conta como pulada, e não falha', async () => {
		const id = await conversaCom(['nova', AGORA])
		const apagar = bed.resolve<ApagarMensagensAntigas>(ApagarMensagensAntigas)
		const erro = await erroDe(apagar.execute({ conversaId: id, antesDe: UM_ANO_ANTES }, sistema))
		expect(erro.code).toBe('MENSAGENS_JA_APAGADAS')
		expect(await textos()).toEqual(['nova'])
	})

	it('na rotina, a conversa que outra execução limpou depois da lista é pulada, e não falha', async () => {
		const id = await conversaCom(['nova', AGORA])
		const candidatos = bed.resolve<Candidatos>(Candidatos)
		const lista = spyOn(candidatos, 'conversasComMensagemAntesDe').mockResolvedValue([id])
		try {
			const saida = await diaria.execute({}, sistema)
			expect([saida.mensagensApagadas, saida.pulados, saida.falhas]).toEqual([0, 1, 0])
		} finally {
			lista.mockRestore()
		}
	})

	it('só a rotina roda: sem o contexto de sistema, recusa', async () => {
		const id = await conversaCom(['velha', new Date('2026-01-10T10:00:00Z')])
		const apagar = bed.resolve<ApagarMensagensAntigas>(ApagarMensagensAntigas)
		await erroDe(apagar.execute({ conversaId: id, antesDe: UM_ANO_ANTES }, {}))
		expect(await textos()).toEqual(['velha'])
	})
})
