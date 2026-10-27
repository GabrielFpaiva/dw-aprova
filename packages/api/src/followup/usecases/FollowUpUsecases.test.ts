import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { FollowUp } from '@followup/entities'
import { EstadoDoFollowUp, MotivoDoFollowUp } from '@followup/enums'
import { INSTANCE_REGISTRY as FOLLOWUP } from '@followup/registry'
import { FollowUpRepository } from '@followup/repositories'
import { Relogio } from '@hub/objects'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, processoCaixa, followUp as tabela, usuario } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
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
import { eq } from 'drizzle-orm'
import { ListarFollowUps, RegistrarContatoDoFollowUp } from './index'

const como = (papel: Papel, id: string = randomUUID()): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})
const gerente = como(Papel.GERENTE, ADMIN_ID)
const corretor = como(Papel.CORRETOR, CORRETOR_ID)
const outroCorretor = como(Papel.CORRETOR, OUTRO_CORRETOR)
const correspondente = como(Papel.CORRESPONDENTE, CORRESPONDENTE_ID)

/** 30/10 às 21 h em Fortaleza — já é 31/10 em UTC, e "hoje" ainda é 30/10. */
let agora = new Date('2026-10-31T00:00:00.000Z')
class RelogioFixo extends Relogio {
	agora(): Date {
		return agora
	}
}
const RELOGIO: InstanceRegistry = {
	mock: [{ token: Relogio, instance: RelogioFixo }],
	integration: [{ token: Relogio, instance: RelogioFixo }],
	real: [{ token: Relogio, instance: RelogioFixo }],
}

/** Criado em 30/09: o próximo contato é 30/10. */
const CRIADO = new Date('2026-09-30T15:00:00.000Z')

describe('follow-up · usecases', () => {
	let bed: TestBed
	let cenario: Awaited<ReturnType<typeof criarProcessoCompleto>>

	const usecase = <T>(token: new (...args: never[]) => T): T => bed.resolve<T>(token)
	const listar = (quem = corretor) => usecase(ListarFollowUps).execute({}, quem)
	const registrar = (id: string, desfecho: string, quem = corretor) =>
		usecase(RegistrarContatoDoFollowUp).execute({ id, desfecho } as never, quem)

	const agendar = async (dados: Partial<Parameters<typeof FollowUp.agendar>[0]> = {}, criado = CRIADO) => {
		const f = FollowUp.agendar(
			{
				clienteId: cenario.c.id,
				negociacaoId: cenario.n.id,
				processoId: cenario.p.id,
				motivo: MotivoDoFollowUp.CREDITO_CONDICIONADO,
				...dados,
			},
			criado,
		)
		await bed.resolve<FollowUpRepository>(FollowUpRepository).salvar(f)
		return f.id.value
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, FOLLOWUP, RELOGIO],
			tables: TABELAS,
		})
	})
	beforeEach(async () => {
		agora = new Date('2026-10-31T00:00:00.000Z')
		await bed.reset()
		await semearEquipeCompleta()
		cenario = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
			cliente: 'Jéssica Oliveira',
			// O `created_at` do banco é o relógio real: sem recuar, a negociação nasce depois do follow-up do teste e o retoma.
			negociacao: { createdAt: new Date('2026-09-01T12:00:00.000Z') },
			processo: {
				etapa: 'CREDITO_NAO_APROVADO',
				criadoEm: new Date('2026-09-01T12:00:00.000Z'),
				creditoResultado: 'CONDICIONADO',
				creditoCondicao: 'Entrada de 20%',
				creditoEm: new Date('2026-09-30T12:00:00.000Z'),
				creditoPor: CORRESPONDENTE_ID,
				encerradoEm: new Date('2026-09-30T12:00:00.000Z'),
			},
		})
	})
	afterAll(() => bed.destroy())

	describe('ListarFollowUps', () => {
		it('o corretor vê o follow-up do cliente dele, com o motivo, a condição, o WhatsApp e a situação de hoje', async () => {
			const id = await agendar()

			const lista = await listar()

			expect(lista.contagem).toEqual({ total: 1, hoje: 1, atrasados: 0 })
			expect(lista.itens).toEqual([
				{
					id,
					clienteId: cenario.c.id,
					cliente: 'Jéssica Oliveira',
					telefone: cenario.c.telefone,
					motivo: MotivoDoFollowUp.CREDITO_CONDICIONADO,
					condicao: 'Entrada de 20%',
					proximoContatoEm: '2026-10-30',
					situacao: 'HOJE',
					contatos: 0,
					ultimoContatoEm: null,
					corretor: { id: CORRETOR_ID, nome: 'Corretor de Teste' },
					daCarteira: true,
				},
			])
		})

		it('atrasado e agendado pelo relógio da aplicação, na leitura', async () => {
			await agendar()
			agora = new Date('2026-11-02T12:00:00.000Z')
			expect((await listar()).itens[0]?.situacao).toBe('ATRASADO')
			expect((await listar()).contagem).toEqual({ total: 1, hoje: 0, atrasados: 1 })
			agora = new Date('2026-10-29T12:00:00.000Z')
			expect((await listar()).itens[0]?.situacao).toBe('AGENDADO')
			expect((await listar()).contagem).toEqual({ total: 1, hoje: 0, atrasados: 0 })
		})

		it('o de origem vê, fora da carteira dele; o responsável, não; o Gerente vê todos', async () => {
			await criarLead({ clienteId: cenario.c.id, corretorOrigemId: OUTRO_CORRETOR })
			await agendar()

			expect((await listar()).itens).toHaveLength(0)
			expect((await listar()).contagem.total).toBe(0)
			const doOutro = await listar(outroCorretor)
			expect(doOutro.itens[0]).toMatchObject({
				corretor: { id: OUTRO_CORRETOR },
				daCarteira: false,
			})
			expect((await listar(gerente)).itens[0]).toMatchObject({
				corretor: { id: OUTRO_CORRETOR },
				daCarteira: true,
			})
		})

		it('sem corretor ativo, o follow-up é do Gerente: aparece para ele, sem corretor', async () => {
			await agendar()
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			expect((await listar(gerente)).itens[0]?.corretor).toBeNull()
		})

		/** Task 118, passo 3 (C-5): o follow-up do cliente da gerente é dela, e ela o vê no modo corretor. */
		it('a gerente no modo corretor vê o follow-up do cliente dela; o corretor de antes, não', async () => {
			await db.update(cliente).set({ corretorId: ADMIN_ID }).where(eq(cliente.id, cenario.c.id))
			await agendar()
			const noModo = { usuario: { ...gerente.usuario, papel: Papel.CORRETOR, papelReal: Papel.GERENTE } }

			expect((await listar(noModo)).itens[0]).toMatchObject({ corretor: { id: ADMIN_ID }, daCarteira: true })
			expect((await listar()).itens).toHaveLength(0)
			expect((await listar(gerente)).itens[0]?.corretor).toMatchObject({ id: ADMIN_ID })
		})

		it('o retomado e o encerrado saem da lista e da contagem', async () => {
			const id = await agendar()
			await criarProcesso({
				negociacaoId: cenario.n.id,
				abertoPor: CORRETOR_ID,
				criadoEm: new Date('2026-10-15T12:00:00.000Z'),
			})
			expect((await listar()).itens).toHaveLength(0)
			expect((await listar(gerente)).contagem.total).toBe(0)

			await db.delete(processoCaixa).where(eq(processoCaixa.etapa, 'DOCUMENTOS_RECEBIDOS'))
			await db
				.update(tabela)
				.set({ estado: 'ENCERRADO', encerramento: 'SEM_INTERESSE', encerradoEm: agora })
				.where(eq(tabela.id, id))
			expect((await listar(gerente)).itens).toHaveLength(0)
		})

		it('o correspondente não lê', async () => {
			expect((await erroDe(listar(correspondente))).message).toContain('NAO_AUTORIZADO')
		})
	})

	describe('RegistrarContatoDoFollowUp', () => {
		it('o próximo: 30 dias depois de hoje (Fortaleza), contado e auditado', async () => {
			const id = await agendar()

			const saida = await registrar(id, 'PROXIMO')

			expect(saida).toEqual({ estado: EstadoDoFollowUp.ATIVO, proximoContatoEm: '2026-11-29', contatos: 1 })
			const [evento] = await eventosDe('registrar_contato_do_follow_up')
			expect(evento).toMatchObject({
				entidade: 'follow_up',
				entidadeId: id,
				clienteId: cenario.c.id,
				dados: { desfecho: 'PROXIMO', proximoContatoEm: '2026-11-29', contatos: 1 },
			})
			expect((await listar()).itens[0]).toMatchObject({ situacao: 'AGENDADO', contatos: 1 })
		})

		it('sem interesse e retomou encerram: o follow-up sai da lista', async () => {
			for (const desfecho of ['SEM_INTERESSE', 'RETOMOU']) {
				await db.delete(tabela)
				const id = await agendar()
				expect(await registrar(id, desfecho, gerente)).toEqual({
					estado: EstadoDoFollowUp.ENCERRADO,
					proximoContatoEm: null,
					contatos: 1,
				})
				expect((await listar(gerente)).itens).toHaveLength(0)
			}
		})

		it('o corretor que não é o dele recebe 404; o Gerente registra em qualquer um', async () => {
			const id = await agendar()
			expect((await erroDe(registrar(id, 'PROXIMO', outroCorretor))).message).toContain(
				'FOLLOW_UP_NAO_ENCONTRADO',
			)
			expect((await erroDe(registrar(randomUUID(), 'PROXIMO'))).message).toContain('FOLLOW_UP_NAO_ENCONTRADO')
			await registrar(id, 'PROXIMO', gerente)
			expect(await eventosDe('registrar_contato_do_follow_up')).toHaveLength(1)
		})

		it('o encerrado é 409 FOLLOW_UP_ENCERRADO, sem gravar', async () => {
			const id = await agendar()
			await registrar(id, 'SEM_INTERESSE')
			expect((await erroDe(registrar(id, 'PROXIMO'))).message).toContain('FOLLOW_UP_ENCERRADO')
			expect(await eventosDe('registrar_contato_do_follow_up')).toHaveLength(1)
		})

		it('o retomado é 409 FOLLOW_UP_RETOMADO, sem gravar', async () => {
			const id = await agendar()
			await criarProcesso({
				negociacaoId: cenario.n.id,
				abertoPor: CORRETOR_ID,
				criadoEm: new Date('2026-10-15T12:00:00.000Z'),
			})
			expect((await erroDe(registrar(id, 'PROXIMO'))).message).toContain('FOLLOW_UP_RETOMADO')
			expect(await eventosDe('registrar_contato_do_follow_up')).toHaveLength(0)
		})

		it('desfecho fora da lista é recusado na entrada', async () => {
			const id = await agendar()
			expect((await erroDe(registrar(id, 'TALVEZ'))).name).toBe('ZodError')
		})
	})
})
