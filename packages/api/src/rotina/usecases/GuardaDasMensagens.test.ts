import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal } from '@atendimento/enums'
import { INSTANCE_REGISTRY as ATENDIMENTO_REGISTRY } from '@atendimento/registry'
import { ConversaRepository, MensagemRepository } from '@atendimento/repositories'
import { ApagarMensagensAntigas } from '@atendimento/usecases'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { Candidatos } from '@rotina/repositories'
import { db } from '@shared/db/drizzle'
import { mensagem } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import type { InstanceRegistry } from '@shared/types/Registry'
import { eventosDe, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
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

	it('a conversa fica, mesmo sem nenhuma mensagem: a D-9 é das mensagens', async () => {
		const id = await conversaCom(['velha', new Date('2026-01-10T10:00:00Z')])
		await diaria.execute({}, sistema)
		expect(await textos()).toEqual([])
		expect((await conversas.findById(id))?.qualificacao.nome).toBe('Carla')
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
