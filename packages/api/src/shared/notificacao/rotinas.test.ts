import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria, notificacao, usuario } from '@shared/db/drizzle/schema'
import { EmailProvider, type EnvioDeEmail, MockEmailProvider } from '@shared/email'
import { ADMIN_ID, CORRETOR_ID, semearEquipeCompleta, TABELAS, truncar } from '@test/support'
import { eq } from 'drizzle-orm'
import { DespachoDeNotificacoes } from './despacho'
import type { EstadoEmail } from './enums'

const AGORA = new Date('2026-09-22T11:00:00.000Z')
const minutosAtras = (m: number) => new Date(AGORA.getTime() - m * 60_000)

class EmailQueFalha extends EmailProvider {
	async enviar(_envio: EnvioDeEmail): Promise<void> {
		throw new Error('Resend fora do ar')
	}
}

async function semear(
	destinatarioId: string,
	{
		email = 'PENDENTE',
		titulo = 'Interesse novo',
		criadaEm = AGORA,
		tentativas = 0,
		tentadoEm = null,
	}: {
		email?: EstadoEmail
		titulo?: string
		criadaEm?: Date
		tentativas?: number
		tentadoEm?: Date | null
	} = {},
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
		tipo: 'INTERESSE_NOVO',
		titulo,
		descricao: 'Thiago Souza · Parque das Flores · A · 101',
		entidade: 'interesse',
		entidadeId: randomUUID(),
		eventoAuditoriaId: eventoId,
		email,
		criadaEm,
		emailTentativas: tentativas,
		emailTentadoEm: tentadoEm,
	})
	return id
}

async function linha(id: string) {
	const [encontrada] = await db.select().from(notificacao).where(eq(notificacao.id, id))
	return encontrada
}

describe('despacho · rotinas de e-mail', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('o despacho conta a tentativa', async () => {
		const id = await semear(ADMIN_ID)
		await new DespachoDeNotificacoes(new EmailQueFalha()).despachar([id])

		expect((await linha(id))?.emailTentativas).toBe(1)
	})

	describe('resumo diário', () => {
		it('um e-mail por destinatário, só com os títulos, e as linhas viram ENVIADO', async () => {
			const a = await semear(ADMIN_ID, { email: 'AGUARDANDO_RESUMO', titulo: 'Documento para revisar' })
			const b = await semear(ADMIN_ID, { email: 'AGUARDANDO_RESUMO', titulo: 'Processo parado há 11 dias' })
			const c = await semear(CORRETOR_ID, { email: 'AGUARDANDO_RESUMO' })
			await semear(CORRETOR_ID, { email: 'PENDENTE' })
			const email = new MockEmailProvider()

			const atendidos = await new DespachoDeNotificacoes(email).enviarResumoDiario()

			expect(atendidos).toBe(2)
			expect(email.enviados.map(e => e.para).sort()).toEqual([
				'admin@dwimoveisjp.com.br',
				'corretor@dwimoveisjp.com.br',
			])
			const doAdmin = email.enviados.find(e => e.para === 'admin@dwimoveisjp.com.br')
			expect(doAdmin?.assunto).toBe('DW Hub · Resumo do dia')
			expect(doAdmin?.html).toContain('Documento para revisar')
			expect(doAdmin?.html).toContain('Processo parado há 11 dias')
			expect(doAdmin?.html).not.toContain('Thiago')
			for (const id of [a, b, c]) expect((await linha(id))?.email).toBe('ENVIADO')
		})

		it('lista no máximo 20 títulos e diz quantos faltaram', async () => {
			for (let i = 0; i < 23; i++)
				await semear(ADMIN_ID, { email: 'AGUARDANDO_RESUMO', titulo: `Aviso ${i}` })
			const email = new MockEmailProvider()

			await new DespachoDeNotificacoes(email).enviarResumoDiario()

			expect(email.enviados[0]?.html).toContain('e mais 3')
			// 20 títulos, mais o item "e mais 3." que fecha a lista
			expect(email.enviados[0]?.html.match(/<li /g)).toHaveLength(21)
		})

		it('falha no envio deixa as linhas para o resumo de amanhã', async () => {
			const id = await semear(ADMIN_ID, { email: 'AGUARDANDO_RESUMO' })

			const atendidos = await new DespachoDeNotificacoes(new EmailQueFalha()).enviarResumoDiario()

			expect(atendidos).toBe(0)
			expect((await linha(id))?.email).toBe('AGUARDANDO_RESUMO')
		})

		it('usuário desativado não recebe', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, ADMIN_ID))
			const id = await semear(ADMIN_ID, { email: 'AGUARDANDO_RESUMO' })
			const email = new MockEmailProvider()

			await new DespachoDeNotificacoes(email).enviarResumoDiario()

			expect(email.enviados).toEqual([])
			expect((await linha(id))?.email).toBe('AGUARDANDO_RESUMO')
		})

		it('rodar duas vezes não reenvia', async () => {
			await semear(ADMIN_ID, { email: 'AGUARDANDO_RESUMO' })
			const email = new MockEmailProvider()
			const despacho = new DespachoDeNotificacoes(email)

			await despacho.enviarResumoDiario()
			const segunda = await despacho.enviarResumoDiario()

			expect(segunda).toBe(0)
			expect(email.enviados).toHaveLength(1)
		})
	})

	describe('reenvio', () => {
		it('pega o PENDENTE velho e o FALHOU elegível, e deixa o resto', async () => {
			const pendenteVelho = await semear(ADMIN_ID, { email: 'PENDENTE', criadaEm: minutosAtras(6) })
			const pendenteNovo = await semear(ADMIN_ID, { email: 'PENDENTE', criadaEm: minutosAtras(1) })
			const falhouElegivel = await semear(ADMIN_ID, {
				email: 'FALHOU',
				criadaEm: minutosAtras(60),
				tentativas: 1,
				tentadoEm: minutosAtras(20),
			})
			const falhouCedo = await semear(ADMIN_ID, {
				email: 'FALHOU',
				criadaEm: minutosAtras(60),
				tentativas: 1,
				tentadoEm: minutosAtras(5),
			})
			const esgotado = await semear(ADMIN_ID, {
				email: 'FALHOU',
				criadaEm: minutosAtras(120),
				tentativas: 3,
				tentadoEm: minutosAtras(60),
			})
			const email = new MockEmailProvider()

			const reenviados = await new DespachoDeNotificacoes(email).reenviar(AGORA)

			expect(reenviados).toBe(2)
			expect((await linha(pendenteVelho))?.email).toBe('ENVIADO')
			expect((await linha(falhouElegivel))?.email).toBe('ENVIADO')
			expect((await linha(falhouElegivel))?.emailTentativas).toBe(2)
			expect((await linha(pendenteNovo))?.email).toBe('PENDENTE')
			expect((await linha(falhouCedo))?.email).toBe('FALHOU')
			expect((await linha(esgotado))?.email).toBe('FALHOU')
		})

		it('usuário desativado não recebe o reenvio', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, ADMIN_ID))
			const id = await semear(ADMIN_ID, { email: 'PENDENTE', criadaEm: minutosAtras(10) })
			const email = new MockEmailProvider()

			await new DespachoDeNotificacoes(email).reenviar(AGORA)

			expect(email.enviados).toEqual([])
			expect((await linha(id))?.email).toBe('PENDENTE')
		})
	})
})
