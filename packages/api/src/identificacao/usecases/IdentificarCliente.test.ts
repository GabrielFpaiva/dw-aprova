import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { LimiteDeIdentificacao } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { cliente, desafioDeIdentificacao, envioDoCodigo } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { eq } from 'drizzle-orm'
import { IdentificarCliente } from './IdentificarCliente'

const CPF_CONHECIDO = '52998224725'
const CPF_NOVO = '11144477735'
const ACEITE = { versao: TERMOS_VIGENTES }

describe('IdentificarCliente (abre o desafio)', () => {
	let bed: TestBed
	let identificar: IdentificarCliente
	let email: MockEmailProvider

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY, LEAD_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		identificar = bed.resolve(IdentificarCliente)
		email = bed.resolve(EmailProvider) as MockEmailProvider
	})

	beforeEach(async () => {
		await bed.reset()
		email.enviados.length = 0
		// o limite é singleton e em memória: cada teste começa com as contagens zeradas
		bed
			.resolve<LimiteDeIdentificacao>(LimiteDeIdentificacao)
			.configurar({ limitePorCpf: 5, limiteDeNovos: 100 })
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('CPF com e-mail no cadastro: manda o código para esse e-mail e devolve só o mascarado', async () => {
		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))

		const r = await identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})
		expect(r).toMatchObject({ situacao: 'CODIGO_ENVIADO', destino: 'm***@gmail.com' })
		expect(email.enviados.map(e => e.para)).toEqual(['maria@gmail.com'])
		expect(JSON.stringify(r)).not.toContain('token')
	})

	it('o pedido de código fica no histórico do cliente, mas o autor é o sistema: ninguém provou ser ele', async () => {
		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		await identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})
		const [evento] = await eventosDe('identificar_cliente')
		expect(evento?.clienteId).toBe(CLIENTE_ID)
		expect(evento?.autorTipo).toBe('SISTEMA')
		expect(evento?.autorId).toBeNull()
	})

	describe('o envio do código (review do Codex na #269)', () => {
		beforeEach(async () => {
			await semearCliente()
			await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		})

		it('o e-mail sai depois do commit: o desafio já está gravado quando o provedor é chamado', async () => {
			let visiveis = -1
			const espiao = spyOn(email, 'enviar').mockImplementation(async () => {
				// outra conexão: só vê o desafio se a transação já terminou
				visiveis = (await db.select().from(desafioDeIdentificacao)).length
			})
			try {
				await identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})
			} finally {
				espiao.mockRestore()
			}
			expect(visiveis).toBe(1)
		})

		it('o provedor falhou: ENVIO_INDISPONIVEL, e o desafio e o envio ficam gravados', async () => {
			const espiao = spyOn(email, 'enviar').mockImplementation(() => Promise.reject(new Error('resend caiu')))
			const erros = spyOn(console, 'error').mockImplementation(() => {})
			try {
				const { error } = await tryCatchAsync(() =>
					identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {}),
				)
				expect((error as { code?: string } | null)?.code).toBe('ENVIO_INDISPONIVEL')
			} finally {
				espiao.mockRestore()
				erros.mockRestore()
			}
			expect(await db.select().from(desafioDeIdentificacao)).toHaveLength(1)
			expect(await db.select().from(envioDoCodigo)).toHaveLength(1)
		})

		it('cinco pedidos do mesmo CPF ao mesmo tempo: só três e-mails saem', async () => {
			const resultados = await Promise.allSettled(
				Array.from({ length: 5 }, () => identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})),
			)
			expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(3)
			expect(email.enviados).toHaveLength(3)
		})
	})

	it('CPF cadastrado sem e-mail: fala com a DW, sem desafio e sem envio', async () => {
		await semearCliente()
		const r = await identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})
		expect(r).toEqual({ situacao: 'FALE_COM_A_DW' })
		expect(email.enviados).toHaveLength(0)
		expect(await db.select().from(desafioDeIdentificacao)).toHaveLength(0)
	})

	it('CPF desconhecido: pede contato e não cria cliente', async () => {
		const r = await identificar.execute({ cpf: CPF_NOVO, aceite: ACEITE }, {})
		expect(r.situacao).toBe('INFORME_CONTATO')
		expect(email.enviados).toHaveLength(0)
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('o quarto envio do mesmo CPF na hora é excesso', async () => {
		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		for (let i = 0; i < 3; i++) await identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})
		const { error } = await tryCatchAsync(() =>
			identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {}),
		)
		expect((error as { code?: string }).code).toBe('IDENTIFICACAO_EM_EXCESSO')
		expect(email.enviados).toHaveLength(3)
	})

	/** Task 52, camada 2: o atrito por CPF vale antes de tocar o banco. */
	it('o mesmo CPF passa 5 vezes na hora; a sexta é IDENTIFICACAO_EM_EXCESSO e não mexe no banco', async () => {
		for (let i = 0; i < 5; i++) await identificar.execute({ cpf: CPF_NOVO, aceite: ACEITE }, {})
		const antes = await db.select().from(desafioDeIdentificacao)
		const { error } = await tryCatchAsync(() => identificar.execute({ cpf: CPF_NOVO, aceite: ACEITE }, {}))

		expect((error as { code?: string }).code).toBe('IDENTIFICACAO_EM_EXCESSO')
		expect(await db.select().from(desafioDeIdentificacao)).toHaveLength(antes.length)
		expect(await eventosDe('identificar_cliente')).toHaveLength(5)
	})

	it('deixa um evento por identificação, nos três caminhos, e nunca o CPF', async () => {
		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		await identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})
		await identificar.execute({ cpf: CPF_NOVO, aceite: ACEITE }, {})
		await db.update(cliente).set({ email: null }).where(eq(cliente.id, CLIENTE_ID))
		await identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})

		const eventos = await eventosDe('identificar_cliente')
		expect(eventos.map(e => (e.dados as { situacao: string }).situacao).sort()).toEqual([
			'CODIGO_ENVIADO',
			'FALE_COM_A_DW',
			'INFORME_CONTATO',
		])
		expect(JSON.stringify(eventos)).not.toContain(CPF_CONHECIDO)
		expect(JSON.stringify(eventos)).not.toContain(CPF_NOVO)
	})

	describe('aceite dos termos (task 29, frente 3)', () => {
		it('sem aceite: TERMOS_DESATUALIZADOS, e nenhum desafio nasce', async () => {
			const erro = (await tryCatchAsync(() => identificar.execute({ cpf: CPF_NOVO }, {}))).error as {
				code?: string
			}
			expect(erro?.code).toBe('TERMOS_DESATUALIZADOS')
			expect(await db.select().from(desafioDeIdentificacao)).toHaveLength(0)
		})

		it('a recusa por termos não gasta a cota do CPF: 5 sem aceite, e o pedido válido seguinte passa', async () => {
			for (let i = 0; i < 5; i++)
				expect((await tryCatchAsync(() => identificar.execute({ cpf: CPF_NOVO }, {}))).error).toMatchObject({
					code: 'TERMOS_DESATUALIZADOS',
				})
			expect((await identificar.execute({ cpf: CPF_NOVO, aceite: ACEITE }, {})).situacao).toBe(
				'INFORME_CONTATO',
			)
		})

		/** Plano da frente 4, P17: a troca para `2026-11` não trava o app já instalado, que manda a `2026-10`. */
		it('o app de antes, com os termos 2026-10, ainda entra', async () => {
			expect((await identificar.execute({ cpf: CPF_NOVO, aceite: { versao: '2026-10' } }, {})).situacao).toBe(
				'INFORME_CONTATO',
			)
		})

		it('versão velha: TERMOS_DESATUALIZADOS', async () => {
			const erro = (
				await tryCatchAsync(() => identificar.execute({ cpf: CPF_NOVO, aceite: { versao: '2025-01' } }, {}))
			).error as { code?: string }
			expect(erro?.code).toBe('TERMOS_DESATUALIZADOS')
		})

		it('os três caminhos levam a versão ao evento: no FALE_COM_A_DW, sem desafio, ela fica só ali', async () => {
			await semearCliente()
			await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
			await identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})
			await identificar.execute({ cpf: CPF_NOVO, aceite: ACEITE }, {})
			await db.update(cliente).set({ email: null }).where(eq(cliente.id, CLIENTE_ID))
			await identificar.execute({ cpf: CPF_CONHECIDO, aceite: ACEITE }, {})

			const eventos = await eventosDe('identificar_cliente')
			expect(
				eventos
					.map(e => [
						(e.dados as { situacao: string }).situacao,
						(e.dados as { termosVersao?: string }).termosVersao,
					])
					.sort(),
			).toEqual([
				['CODIGO_ENVIADO', TERMOS_VIGENTES],
				['FALE_COM_A_DW', TERMOS_VIGENTES],
				['INFORME_CONTATO', TERMOS_VIGENTES],
			])
		})

		it('o desafio guarda a versão, e a auditoria também', async () => {
			await identificar.execute({ cpf: CPF_NOVO, aceite: ACEITE }, {})
			const [linha] = await db.select().from(desafioDeIdentificacao)
			expect(linha?.termosVersao).toBe(TERMOS_VIGENTES)
			const [evento] = await eventosDe('identificar_cliente')
			expect(evento?.dados).toMatchObject({ termosVersao: TERMOS_VIGENTES })
		})
	})
})
