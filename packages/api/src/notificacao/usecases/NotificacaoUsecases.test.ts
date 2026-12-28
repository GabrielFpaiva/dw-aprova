import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@notificacao/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria, notificacao, preferenciaNotificacao } from '@shared/db/drizzle/schema'
import type { TipoNotificacao } from '@shared/notificacao'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, CORRETOR_ID, eventosDe, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { eq } from 'drizzle-orm'
import { ZodError } from 'zod'
import { EditarPreferencias } from './EditarPreferencias'
import { ListarNotificacoes } from './ListarNotificacoes'
import { MarcarNotificacaoComoLida } from './MarcarNotificacaoComoLida'
import { MarcarTodasComoLidas } from './MarcarTodasComoLidas'
import { VerPreferencias } from './VerPreferencias'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const cliente = {
	usuario: { id: randomUUID(), email: 'cliente@dw.com', papel: Papel.CLIENTE } satisfies AuthenticatedUser,
}

/** Uma notificação pronta, com o evento que a gerou — o que o gancho da auditoria gravaria. */
async function semearNotificacao(
	destinatarioId: string,
	{
		tipo = 'INTERESSE_NOVO',
		lida = false,
		criadaEm = new Date(),
	}: { tipo?: TipoNotificacao; lida?: boolean; criadaEm?: Date } = {},
): Promise<string> {
	const eventoId = randomUUID()
	await db.insert(eventoAuditoria).values({
		id: eventoId,
		acao: 'registrar_interesse',
		autorTipo: 'SISTEMA',
		entidade: 'interesse',
		entidadeId: randomUUID(),
		dados: {},
	})
	const id = randomUUID()
	await db.insert(notificacao).values({
		id,
		destinatarioId,
		tipo,
		titulo: 'Interesse novo',
		descricao: 'Thiago Souza · Parque das Flores · A · 101',
		entidade: 'interesse',
		entidadeId: randomUUID(),
		eventoAuditoriaId: eventoId,
		email: 'ENVIADO',
		lidaEm: lida ? new Date() : null,
		criadaEm,
	})
	return id
}

describe('notificação · central e preferências', () => {
	let bed: TestBed

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	describe('ListarNotificacoes', () => {
		it('lista só as próprias, a mais nova primeiro, com a contagem das abas', async () => {
			const antiga = await semearNotificacao(CORRETOR_ID, {
				criadaEm: new Date('2026-09-01T10:00:00Z'),
				lida: true,
			})
			const nova = await semearNotificacao(CORRETOR_ID, {
				tipo: 'RETORNO_DA_CAIXA',
				criadaEm: new Date('2026-09-02T10:00:00Z'),
			})
			await semearNotificacao(ADMIN_ID)

			const saida = await bed.resolve<ListarNotificacoes>(ListarNotificacoes).execute({}, corretor)

			expect(saida.itens.map(i => i.id)).toEqual([nova, antiga])
			expect(saida.itens[1]?.lida).toBe(true)
			expect(saida.contagem).toEqual({
				total: 2,
				naoLidas: 1,
				porTipo: { INTERESSE_NOVO: 1, RETORNO_DA_CAIXA: 1 },
				naoLidasPorTipo: { RETORNO_DA_CAIXA: 1 },
			})
		})

		/** Os seletores da aba "Não lidas" contam as não lidas, e não o total (filtros de 20/10, decisão 5). */
		it('conta as não lidas de cada tipo, só as de quem lê', async () => {
			await semearNotificacao(CORRETOR_ID, { tipo: 'DOCUMENTO_PARA_REVISAR' })
			await semearNotificacao(CORRETOR_ID, { tipo: 'DOCUMENTO_PARA_REVISAR', lida: true })
			await semearNotificacao(CORRETOR_ID, { tipo: 'PROCESSO_PARADO', lida: true })
			await semearNotificacao(ADMIN_ID, { tipo: 'PROCESSO_PARADO' })

			const { contagem } = await bed.resolve<ListarNotificacoes>(ListarNotificacoes).execute({}, corretor)

			expect(contagem.porTipo).toEqual({ DOCUMENTO_PARA_REVISAR: 2, PROCESSO_PARADO: 1 })
			// o tipo sem não lida fica de fora, como no `porTipo` o tipo sem nenhuma
			expect(contagem.naoLidasPorTipo).toEqual({ DOCUMENTO_PARA_REVISAR: 1 })
		})

		it('filtra por não lidas e por tipo, vindos da query string', async () => {
			await semearNotificacao(CORRETOR_ID, { lida: true })
			const naoLida = await semearNotificacao(CORRETOR_ID)
			const caixa = await semearNotificacao(CORRETOR_ID, { tipo: 'RETORNO_DA_CAIXA' })
			const usecase = bed.resolve<ListarNotificacoes>(ListarNotificacoes)

			const naoLidas = await usecase.execute({ naoLidas: 'true', tipos: 'INTERESSE_NOVO' }, corretor)
			const porTipo = await usecase.execute(
				{ tipos: 'RETORNO_DA_CAIXA,PENDENCIA_DO_CORRESPONDENTE' },
				corretor,
			)

			expect(naoLidas.itens.map(i => i.id)).toEqual([naoLida])
			expect(porTipo.itens.map(i => i.id)).toEqual([caixa])
		})

		it('recusa tipo que não existe', async () => {
			const { error } = await tryCatchAsync(() =>
				bed.resolve<ListarNotificacoes>(ListarNotificacoes).execute({ tipos: 'QUALQUER' }, corretor),
			)
			expect(error).toBeTruthy()
		})

		it('cliente não tem central do Hub', async () => {
			const { error } = await tryCatchAsync(() =>
				bed.resolve<ListarNotificacoes>(ListarNotificacoes).execute({}, cliente),
			)
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		})
	})

	describe('MarcarNotificacaoComoLida', () => {
		it('marca, audita, e a segunda vez mantém a primeira leitura', async () => {
			const id = await semearNotificacao(CORRETOR_ID)
			const usecase = bed.resolve<MarcarNotificacaoComoLida>(MarcarNotificacaoComoLida)

			await usecase.execute({ id }, corretor)
			const [primeira] = await db.select().from(notificacao).where(eq(notificacao.id, id))
			await usecase.execute({ id }, corretor)
			const [segunda] = await db.select().from(notificacao).where(eq(notificacao.id, id))

			expect(primeira?.lidaEm).toBeInstanceOf(Date)
			expect(segunda?.lidaEm).toEqual(primeira?.lidaEm as Date)
			const eventos = await eventosDe('marcar_notificacao_como_lida')
			expect(eventos.map(e => e.dados)).toEqual([{ retomada: false }, { retomada: true }])
			expect(eventos[0]?.clienteId).toBeNull()
		})

		it('a notificação de outra pessoa não existe para quem pede', async () => {
			const deOutro = await semearNotificacao(ADMIN_ID)

			const { error } = await tryCatchAsync(() =>
				bed.resolve<MarcarNotificacaoComoLida>(MarcarNotificacaoComoLida).execute({ id: deOutro }, corretor),
			)

			expect((error as BaseError).code).toBe('NOTIFICACAO_NAO_ENCONTRADA')
			const [linha] = await db.select().from(notificacao).where(eq(notificacao.id, deOutro))
			expect(linha?.lidaEm).toBeNull()
		})
	})

	it('MarcarTodasComoLidas marca só as próprias não lidas e audita a quantidade', async () => {
		await semearNotificacao(CORRETOR_ID)
		await semearNotificacao(CORRETOR_ID)
		await semearNotificacao(CORRETOR_ID, { lida: true })
		const doAdmin = await semearNotificacao(ADMIN_ID)

		const saida = await bed.resolve<MarcarTodasComoLidas>(MarcarTodasComoLidas).execute({}, corretor)

		expect(saida).toEqual({ quantidade: 2 })
		const [linha] = await db.select().from(notificacao).where(eq(notificacao.id, doAdmin))
		expect(linha?.lidaEm).toBeNull()
		const [evento] = await eventosDe('marcar_todas_como_lidas')
		expect(evento?.dados).toEqual({ quantidade: 2 })
		expect(evento?.entidadeId).toBe(CORRETOR_ID)
	})

	/** O "Marcar estas como lidas" da G02 com filtro (filtros de 20/10, decisão 6). */
	it('MarcarTodasComoLidas com tipos marca só esses tipos, só os próprios, e audita os tipos', async () => {
		const documento = await semearNotificacao(CORRETOR_ID, { tipo: 'DOCUMENTO_PARA_REVISAR' })
		const parado = await semearNotificacao(CORRETOR_ID, { tipo: 'PROCESSO_PARADO' })
		const lead = await semearNotificacao(CORRETOR_ID, { tipo: 'LEAD_ENVIADO' })
		const doAdmin = await semearNotificacao(ADMIN_ID, { tipo: 'DOCUMENTO_PARA_REVISAR' })

		const saida = await bed
			.resolve<MarcarTodasComoLidas>(MarcarTodasComoLidas)
			.execute({ tipos: ['DOCUMENTO_PARA_REVISAR', 'PROCESSO_PARADO'] }, corretor)

		expect(saida).toEqual({ quantidade: 2 })
		const linhas = await db.select({ id: notificacao.id, lidaEm: notificacao.lidaEm }).from(notificacao)
		const lida = (id: string) => linhas.find(l => l.id === id)?.lidaEm !== null
		expect([documento, parado, lead, doAdmin].map(lida)).toEqual([true, true, false, false])
		const [evento] = await eventosDe('marcar_todas_como_lidas')
		expect(evento?.dados).toEqual({ quantidade: 2, tipos: ['DOCUMENTO_PARA_REVISAR', 'PROCESSO_PARADO'] })
	})

	/** `tipos` vazio nunca vira "todas": o filtro sem tipo nenhum não marca nada. */
	it('MarcarTodasComoLidas recusa tipos vazio e não marca nada', async () => {
		const id = await semearNotificacao(CORRETOR_ID)

		const { error } = await tryCatchAsync(() =>
			bed.resolve<MarcarTodasComoLidas>(MarcarTodasComoLidas).execute({ tipos: [] }, corretor),
		)

		expect(error).toBeInstanceOf(ZodError)
		const [linha] = await db.select().from(notificacao).where(eq(notificacao.id, id))
		expect(linha?.lidaEm).toBeNull()
	})

	describe('preferências', () => {
		it('sem nada salvo, todos os e-mails ligados e na hora', async () => {
			const saida = await bed.resolve<VerPreferencias>(VerPreferencias).execute({}, corretor)

			expect(saida.frequencia).toBe('NA_HORA')
			expect(Object.values(saida.emailPorTipo).every(Boolean)).toBe(true)
			expect(Object.keys(saida.emailPorTipo)).toHaveLength(21) // CONVERSA_PARA_A_EQUIPE (130.5), com SIMULACAO_PRONTA (simulação por PDF), LEAD_ENVIADO (task 63), FOLLOW_UP (task 71), FORMULARIO_LIBERADO (task 03), CARTEIRA_RECEBIDA (task 98), ACAO_DA_GERENTE (21/12), LEAD_SEM_CONTATO, LEAD_DEVOLVIDO e DISTRIBUICAO_PAUSADA (distribuição automática)
		})

		it('editar grava os tipos desligados, audita, e a leitura devolve o que foi salvo', async () => {
			const atual = await bed.resolve<VerPreferencias>(VerPreferencias).execute({}, corretor)
			const pedido = {
				emailPorTipo: { ...atual.emailPorTipo, INTERESSE_NOVO: false },
				frequencia: 'RESUMO_DIARIO' as const,
			}

			await bed.resolve<EditarPreferencias>(EditarPreferencias).execute(pedido, corretor)
			const depois = await bed.resolve<VerPreferencias>(VerPreferencias).execute({}, corretor)

			expect(depois).toEqual(pedido)
			const [linha] = await db
				.select()
				.from(preferenciaNotificacao)
				.where(eq(preferenciaNotificacao.usuarioId, CORRETOR_ID))
			expect(linha?.tiposSemEmail).toEqual(['INTERESSE_NOVO'])
			const [evento] = await eventosDe('editar_preferencias_de_notificacao')
			expect(evento?.dados).toEqual({ tiposSemEmail: ['INTERESSE_NOVO'], frequencia: 'RESUMO_DIARIO' })
		})

		it('editar exige os dez tipos', async () => {
			const { error } = await tryCatchAsync(() =>
				bed
					.resolve<EditarPreferencias>(EditarPreferencias)
					.execute({ emailPorTipo: { INTERESSE_NOVO: false }, frequencia: 'NA_HORA' }, corretor),
			)
			expect(error).toBeTruthy()
		})
	})
})
