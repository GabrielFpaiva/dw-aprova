import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, preAnalise } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRETOR_ID,
	criarCorrespondente,
	criarDocumento,
	eventosDe,
	OUTRO_CORRETOR,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { LiberarPreAprovacaoRecusada } from './LiberarPreAprovacaoRecusada'
import { ObterPreAprovacao } from './ObterPreAprovacao'
import { RecusarPreAprovacao } from './RecusarPreAprovacao'

const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
const outro = { usuario: { id: OUTRO_CORRETOR, email: 'o@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: Papel.GERENTE } }

describe('recusar a pré-aprovação e liberar depois da conversa (task 29, frente 4)', () => {
	let bed: TestBed
	let recusar: RecusarPreAprovacao
	let liberar: LiberarPreAprovacaoRecusada
	let obter: ObterPreAprovacao
	let email: MockEmailProvider
	let jornadas: JornadaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				DOCUMENTO_REGISTRY,
				LEAD_REGISTRY,
				INSTANCE_REGISTRY,
				// a recusa e a liberação reavaliam a pré-análise (task 106.5): os repositórios da escolha e dos fatos
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				FINANCIAMENTO_REGISTRY,
				PRE_ANALISE_REGISTRY,
			],
			tables: TABELAS,
		})
		recusar = bed.resolve(RecusarPreAprovacao)
		liberar = bed.resolve(LiberarPreAprovacaoRecusada)
		obter = bed.resolve(ObterPreAprovacao)
		email = bed.resolve(EmailProvider)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
		email.enviados.length = 0
		await db.insert(cliente).values({
			id: CLIENTE_ID,
			cpf: '52998224725',
			corretorId: CORRETOR_ID,
			origem: 'APP',
			email: 'cliente@exemplo.com',
			rendaTipo: 'FORMAL',
		})
		await jornadas.save(
			Jornada.restore({
				id: crypto.randomUUID(),
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				documentosEnviados: 2,
			}),
		)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const codigo = async (p: Promise<unknown>) => ((await p.catch(e => e)) as BaseError<string>).code

	it('o corretor recusa: RECUSADA, o motivo aparece no detalhe e o cliente recebe o e-mail', async () => {
		expect(await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'Renda incompatível' }, corretor)).toEqual({
			estado: EstadoJornada.RECUSADA,
		})
		expect((await obter.execute({ clienteId: CLIENTE_ID }, gerente)).recusa?.motivo).toBe(
			'Renda incompatível',
		)
		expect(email.enviados.map(e => [e.para, e.assunto])).toEqual([
			['cliente@exemplo.com', 'Sobre a sua pré-aprovação'],
		])
		expect(email.enviados[0]?.html).toContain('CRECI-PB 2067-J')
		expect(email.enviados[0]?.texto).toContain('Sua corretora vai falar com você.')
		const [evento] = await eventosDe('recusar_pre_aprovacao')
		expect(evento?.dados).toEqual({
			motivo: 'Renda incompatível',
			preAnalise: { correspondenteAntes: null, correspondenteDepois: null },
		})
	})

	it('o Gerente libera a recusada: CONTA_LIBERADA (R3), com o e-mail', async () => {
		await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'Renda incompatível' }, gerente)
		expect(
			await liberar.execute({ clienteId: CLIENTE_ID, motivo: 'Conversou com a corretora' }, gerente),
		).toEqual({ estado: EstadoJornada.CONTA_LIBERADA })
		expect(email.enviados.at(-1)?.assunto).toBe('Sua conta está liberada')
		expect(email.enviados.at(-1)?.texto).toContain('Abra o aplicativo da DW Imóveis para ver o resultado.')
	})

	it('o corretor não libera', async () => {
		await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'x x x' }, corretor)
		expect(await codigo(liberar.execute({ clienteId: CLIENTE_ID, motivo: 'y y y' }, corretor))).toBe(
			'NAO_AUTORIZADO',
		)
	})

	it('o corretor de outra carteira não recusa: o cliente não existe para ele', async () => {
		expect(await codigo(recusar.execute({ clienteId: CLIENTE_ID, motivo: 'x x x' }, outro))).toBe(
			'CLIENTE_NAO_ENCONTRADO',
		)
	})

	it('recusar fora de EM_ANALISE e liberar fora de RECUSADA: TRANSICAO_INVALIDA', async () => {
		expect(await codigo(liberar.execute({ clienteId: CLIENTE_ID, motivo: 'y y y' }, gerente))).toBe(
			'TRANSICAO_INVALIDA',
		)
		await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'x x x' }, corretor)
		expect(await codigo(recusar.execute({ clienteId: CLIENTE_ID, motivo: 'x x x' }, corretor))).toBe(
			'TRANSICAO_INVALIDA',
		)
	})

	it('o e-mail que falha não desfaz a recusa', async () => {
		const enviar = email.enviar
		email.enviar = async () => {
			throw new Error('Resend fora do ar')
		}
		try {
			expect((await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'x x x' }, corretor)).estado).toBe(
				EstadoJornada.RECUSADA,
			)
		} finally {
			email.enviar = enviar
		}
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.RECUSADA)
	})

	/** Task 106.5 (C-E4, E-4): a jornada recusada tira a pré-análise; liberada, ela volta se há documento aguardando. */
	describe('a recusa e a liberação reavaliam a pré-análise do correspondente (task 106.5)', () => {
		let correspondenteId: string

		beforeEach(async () => {
			correspondenteId = (await criarCorrespondente()).id
		})

		const daPreAnalise = async () =>
			(await db.select().from(preAnalise).where(eq(preAnalise.clienteId, CLIENTE_ID)))[0] ?? null
		const comDocumentoAguardando = async () => {
			await criarDocumento({ clienteId: CLIENTE_ID, tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO' })
			await db.insert(preAnalise).values({ clienteId: CLIENTE_ID, correspondenteId })
		}
		const trocaDe = async (acao: string) =>
			(await eventosDe(acao)).map(e => (e.dados as { preAnalise?: unknown }).preAnalise)

		it('a recusa encerra a pré-análise aberta, e a trilha diz quem perdeu o acesso', async () => {
			await comDocumentoAguardando()
			await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'Renda incompatível' }, corretor)
			expect((await daPreAnalise())?.encerradaEm).not.toBeNull()
			expect(await trocaDe('recusar_pre_aprovacao')).toEqual([
				{ correspondenteAntes: correspondenteId, correspondenteDepois: null },
			])
		})

		it('a liberação com documento aguardando reabre com o mesmo correspondente (ativo e disponível)', async () => {
			await comDocumentoAguardando()
			await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'Renda incompatível' }, gerente)
			await liberar.execute({ clienteId: CLIENTE_ID, motivo: 'Conversou com a corretora' }, gerente)
			const pa = await daPreAnalise()
			expect(pa?.encerradaEm).toBeNull()
			expect(pa?.correspondenteId).toBe(correspondenteId)
			expect(pa?.reaberturas).toBe(1)
			expect(await trocaDe('liberar_pre_aprovacao_recusada')).toEqual([
				{ correspondenteAntes: null, correspondenteDepois: correspondenteId },
			])
		})

		it('a liberação sem documento aguardando não reabre', async () => {
			await db.insert(preAnalise).values({ clienteId: CLIENTE_ID, correspondenteId })
			await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'Renda incompatível' }, gerente)
			await liberar.execute({ clienteId: CLIENTE_ID, motivo: 'Conversou com a corretora' }, gerente)
			expect((await daPreAnalise())?.encerradaEm).not.toBeNull()
			expect(await trocaDe('liberar_pre_aprovacao_recusada')).toEqual([
				{ correspondenteAntes: null, correspondenteDepois: null },
			])
		})
	})
})
