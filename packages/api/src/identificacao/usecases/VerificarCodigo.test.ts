// packages/api/src/identificacao/usecases/VerificarCodigo.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { LimiteDeIdentificacao } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { DesafioDeIdentificacao } from '@identificacao/entities'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { DesafioRepository, SessaoRepository } from '@identificacao/repositories'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { verificarTokenDeCliente } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import {
	cliente,
	desafioDeIdentificacao,
	jornada,
	lead,
	sessaoDoApp,
	usuario,
} from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	eventosDe,
	semearCliente,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { VerificarCodigo } from './VerificarCodigo'

const CPF_CONHECIDO = '52998224725'
const CPF_NOVO = '11144477735'
const codigoDo = async (p: Promise<unknown>) =>
	((await tryCatchAsync(() => p)).error as { code?: string } | null)?.code

describe('VerificarCodigo', () => {
	let bed: TestBed
	let verificar: VerificarCodigo
	let desafios: DesafioRepository

	/** Um desafio com o código já enviado, como o `IdentificarCliente` e o `InformarContato` deixam. */
	async function desafio(cpf: string, clienteId: string | null, destino: string, codigo = '123456') {
		const d = DesafioDeIdentificacao.abrir({
			cpf,
			clienteId,
			destino,
			agora: new Date(),
			termosVersao: TERMOS_VIGENTES,
		})
		d.enviarCodigo(codigo, new Date())
		await desafios.save(d)
		return d.id.value
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				SHARED_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
				LEAD_REGISTRY,
				JORNADA_REGISTRY,
				INSTANCE_REGISTRY,
			],
			tables: TABELAS,
		})
		verificar = bed.resolve(VerificarCodigo)
		desafios = bed.resolve(DesafioRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
		bed
			.resolve<LimiteDeIdentificacao>(LimiteDeIdentificacao)
			.configurar({ limitePorCpf: 5, limiteDeNovos: 100 })
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('CPF desconhecido: o cliente nasce só aqui, com o e-mail do desafio, o lead e a sessão', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		expect(await db.select().from(cliente)).toHaveLength(0)

		const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})

		const [novo] = await db.select().from(cliente).where(eq(cliente.id, r.clienteId))
		expect(novo?.email).toBe('maria@gmail.com')
		expect(await db.select().from(lead).where(eq(lead.clienteId, r.clienteId))).toHaveLength(1)
		expect(await verificarTokenDeCliente(r.token)).toBe(r.clienteId)
		expect(await db.select().from(sessaoDoApp)).toHaveLength(1)
	})

	it('CPF desconhecido sem link: nasce sem corretor', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})
		const [novo] = await db.select().from(cliente).where(eq(cliente.id, r.clienteId))
		expect(novo?.corretorId).toBeNull()
	})

	it('CPF conhecido: devolve o mesmo cliente, sem lead novo', async () => {
		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		const desafioId = await desafio(CPF_CONHECIDO, CLIENTE_ID, 'maria@gmail.com')
		const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {})
		expect(r.clienteId).toBe(CLIENTE_ID)
		expect(await db.select().from(lead)).toHaveLength(0)
	})

	it('CPF diferente do desafio é DESAFIO_INVALIDO, e ninguém nasce', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		expect(await codigoDo(verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {}))).toBe(
			'DESAFIO_INVALIDO',
		)
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('código errado conta a tentativa mesmo com o erro, e diz quantas sobram', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const { error: erro } = await tryCatchAsync(() =>
			verificar.execute({ desafioId, codigo: '000000', cpf: CPF_NOVO }, {}),
		)
		expect((erro as { code?: string }).code).toBe('CODIGO_INVALIDO')
		expect((erro as { publicDetails?: Record<string, string> }).publicDetails?.tentativasRestantes).toBe('4')
		const salvo = await db.transaction(tx => desafios.findByIdForUpdate(desafioId, tx))
		expect(salvo?.tentativasRestantes).toBe(4)
	})

	it('o código com espaço e zero à esquerda vale', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'm@x.com', '012345')
		const r = await verificar.execute({ desafioId, codigo: ' 012345 ', cpf: CPF_NOVO }, {})
		expect(r.token).toBeTruthy()
	})

	it('dois desafios do mesmo CPF desconhecido verificados criam um cliente só', async () => {
		const a = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const b = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const ra = await verificar.execute({ desafioId: a, codigo: '123456', cpf: CPF_NOVO }, {})
		const rb = await verificar.execute({ desafioId: b, codigo: '123456', cpf: CPF_NOVO }, {})
		expect(rb.clienteId).toBe(ra.clienteId)
		expect(await db.select().from(cliente)).toHaveLength(1)
		expect(await db.select().from(lead)).toHaveLength(1)
	})

	it('desafio inexistente é DESAFIO_INVALIDO', async () => {
		expect(
			await codigoDo(
				verificar.execute({ desafioId: crypto.randomUUID(), codigo: '123456', cpf: CPF_NOVO }, {}),
			),
		).toBe('DESAFIO_INVALIDO')
	})
	it('o corretor do link: o cliente novo nasce com ele e o lead guarda a origem', async () => {
		await db.update(usuario).set({ codigoCorretor: 'ABC234' }).where(eq(usuario.id, CORRETOR_ID))
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const r = await verificar.execute(
			{ desafioId, codigo: '123456', cpf: CPF_NOVO, codigoCorretor: 'abc234' },
			{},
		)
		const [novo] = await db.select().from(cliente).where(eq(cliente.id, r.clienteId))
		expect(novo?.corretorId).toBe(CORRETOR_ID)
		const [l] = await db.select().from(lead).where(eq(lead.clienteId, r.clienteId))
		expect(l?.corretorOrigemId).toBe(CORRETOR_ID)
	})

	it('teto de clientes novos por hora: o desconhecido não nasce, o conhecido passa', async () => {
		bed
			.resolve<LimiteDeIdentificacao>(LimiteDeIdentificacao)
			.configurar({ limitePorCpf: 5, limiteDeNovos: 0 })
		const novo = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		expect(await codigoDo(verificar.execute({ desafioId: novo, codigo: '123456', cpf: CPF_NOVO }, {}))).toBe(
			'IDENTIFICACAO_EM_EXCESSO',
		)
		expect(await db.select().from(cliente)).toHaveLength(0)

		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		const conhecido = await desafio(CPF_CONHECIDO, CLIENTE_ID, 'maria@gmail.com')
		const r = await verificar.execute({ desafioId: conhecido, codigo: '123456', cpf: CPF_CONHECIDO }, {})
		expect(r.clienteId).toBe(CLIENTE_ID)
	})

	it('o teto não queima o código: o mesmo desafio e o mesmo código valem depois', async () => {
		const limite = bed.resolve<LimiteDeIdentificacao>(LimiteDeIdentificacao)
		limite.configurar({ limitePorCpf: 5, limiteDeNovos: 0 })
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		expect(await codigoDo(verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {}))).toBe(
			'IDENTIFICACAO_EM_EXCESSO',
		)
		expect(await db.select().from(cliente)).toHaveLength(0)

		limite.configurar({ limitePorCpf: 5, limiteDeNovos: 100 })
		const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})
		expect(await db.select().from(cliente).where(eq(cliente.id, r.clienteId))).toHaveLength(1)
	})

	it('só o cliente que nasceu gasta vaga do teto: achar o que já existia não gasta', async () => {
		const limite = bed.resolve<LimiteDeIdentificacao>(LimiteDeIdentificacao)
		limite.configurar({ limitePorCpf: 5, limiteDeNovos: 1 })
		const a = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const b = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		await verificar.execute({ desafioId: a, codigo: '123456', cpf: CPF_NOVO }, {})
		// a vaga de 1 já foi, e o segundo desafio do mesmo CPF acha o cliente sem pedir outra
		const rb = await verificar.execute({ desafioId: b, codigo: '123456', cpf: CPF_NOVO }, {})
		expect(rb.token).toBeTruthy()
	})

	it('a transação que desfaz o cliente novo devolve a vaga do teto', async () => {
		const limite = bed.resolve<LimiteDeIdentificacao>(LimiteDeIdentificacao)
		limite.configurar({ limitePorCpf: 5, limiteDeNovos: 1 })
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const sessoes = bed.resolve<SessaoRepository>(SessaoRepository)
		const falha = spyOn(sessoes, 'save').mockImplementationOnce(() => Promise.reject(new Error('caiu')))
		try {
			await tryCatchAsync(() => verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {}))
		} finally {
			falha.mockRestore()
		}
		expect(await db.select().from(cliente)).toHaveLength(0)
		const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})
		expect(r.token).toBeTruthy()
	})

	describe('o token só sai para o e-mail que o código provou', () => {
		it('dois desafios do mesmo CPF desconhecido com e-mails diferentes: o segundo é recusado, sem sessão', async () => {
			const a = await desafio(CPF_NOVO, null, 'maria@gmail.com')
			const b = await desafio(CPF_NOVO, null, 'outra@gmail.com')
			const ra = await verificar.execute({ desafioId: a, codigo: '123456', cpf: CPF_NOVO }, {})
			expect(await codigoDo(verificar.execute({ desafioId: b, codigo: '123456', cpf: CPF_NOVO }, {}))).toBe(
				'DESAFIO_EXPIRADO',
			)
			const sessoes = await db.select().from(sessaoDoApp)
			expect(sessoes).toHaveLength(1)
			expect(sessoes[0]?.clienteId).toBe(ra.clienteId)
			const [c] = await db.select().from(cliente)
			expect(c?.email).toBe('maria@gmail.com')
		})

		it('o corretor cadastra o cliente depois de o desafio abrir: o código do e-mail velho não abre a conta', async () => {
			const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
			await db.insert(cliente).values({ id: CLIENTE_ID, cpf: CPF_NOVO, email: 'do-corretor@dw.com' })
			expect(await codigoDo(verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {}))).toBe(
				'DESAFIO_EXPIRADO',
			)
			expect(await db.select().from(sessaoDoApp)).toHaveLength(0)
			expect(await db.select().from(lead)).toHaveLength(0)
		})

		it('o e-mail do cadastro muda depois de o desafio abrir: recusado, sem sessão', async () => {
			await semearCliente()
			await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
			const desafioId = await desafio(CPF_CONHECIDO, CLIENTE_ID, 'maria@gmail.com')
			await db.update(cliente).set({ email: 'nova@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
			expect(await codigoDo(verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {}))).toBe(
				'DESAFIO_EXPIRADO',
			)
			expect(await db.select().from(sessaoDoApp)).toHaveLength(0)
		})
	})

	describe('aceite e jornada (task 29, frente 3)', () => {
		it('CPF desconhecido: o cliente nasce com o aceite e com a jornada em CPF_INFORMADO', async () => {
			const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
			const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})
			const [novo] = await db.select().from(cliente).where(eq(cliente.id, r.clienteId))
			expect(novo?.termosVersao).toBe(TERMOS_VIGENTES)
			expect(novo?.termosAceitosEm).toBeInstanceOf(Date)
			const [j] = await db.select().from(jornada).where(eq(jornada.clienteId, r.clienteId))
			expect(j?.estado).toBe('CPF_INFORMADO')
		})

		it('CPF conhecido sem jornada (cadastrado no Hub): ganha a jornada e o aceite', async () => {
			await semearCliente()
			await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
			const desafioId = await desafio(CPF_CONHECIDO, CLIENTE_ID, 'maria@gmail.com')
			await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {})
			const [j] = await db.select().from(jornada).where(eq(jornada.clienteId, CLIENTE_ID))
			expect(j?.estado).toBe('CPF_INFORMADO')
			const [c] = await db.select().from(cliente).where(eq(cliente.id, CLIENTE_ID))
			expect(c?.termosVersao).toBe(TERMOS_VIGENTES)
		})

		it('CPF conhecido com jornada adiantada: a jornada não volta ao começo', async () => {
			await semearCliente()
			await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
			await db
				.insert(jornada)
				.values({ id: crypto.randomUUID(), clienteId: CLIENTE_ID, estado: 'PODE_CONTINUAR' })
			const desafioId = await desafio(CPF_CONHECIDO, CLIENTE_ID, 'maria@gmail.com')
			await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {})
			const linhas = await db.select().from(jornada).where(eq(jornada.clienteId, CLIENTE_ID))
			expect(linhas).toHaveLength(1)
			expect(linhas[0]?.estado).toBe('PODE_CONTINUAR')
		})

		it('o código errado não inicia jornada', async () => {
			const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
			await tryCatchAsync(() => verificar.execute({ desafioId, codigo: '000000', cpf: CPF_NOVO }, {}))
			expect(await db.select().from(jornada)).toHaveLength(0)
		})

		/**
		 * Review do Codex na #272: o desafio aberto com outra versão dos termos (a de antes de uma troca do texto) ou
		 * sem aceite (os de antes da 0074) não emite sessão, e a recusa não conta tentativa. O app volta à 03.
		 */
		describe('desafio sem o aceite vigente', () => {
			async function desafioCom(cpf: string, clienteId: string | null, termosVersao: string | null) {
				const aberto = DesafioDeIdentificacao.abrir({
					cpf,
					clienteId,
					destino: 'maria@gmail.com',
					agora: new Date(),
					termosVersao: termosVersao ?? TERMOS_VIGENTES,
				})
				const d =
					termosVersao === null
						? DesafioDeIdentificacao.restore({ ...aberto.props(), termosVersao: null, termosAceitosEm: null })
						: aberto
				d.enviarCodigo('123456', new Date())
				await desafios.save(d)
				return d.id.value
			}

			const tentativas = async (id: string) =>
				(await db.select().from(desafioDeIdentificacao).where(eq(desafioDeIdentificacao.id, id)))[0]
					?.tentativas

			/** Plano da frente 4, P17: o desafio aberto pelo app de antes, com a `2026-10`, entra e copia essa versão. */
			it('o desafio com a versão anterior (2026-10) verifica e entra, com o aceite dessa versão', async () => {
				const desafioId = await desafioCom(CPF_NOVO, null, '2026-10')
				const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})
				expect(r.token).toBeTruthy()
				const [c] = await db.select().from(cliente)
				expect(c?.termosVersao).toBe('2026-10')
			})

			it('versão velha e o código certo: TERMOS_DESATUALIZADOS, sem cliente, sessão, jornada nem tentativa', async () => {
				const desafioId = await desafioCom(CPF_NOVO, null, '2025-01')
				expect(await codigoDo(verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {}))).toBe(
					'TERMOS_DESATUALIZADOS',
				)
				expect(await tentativas(desafioId)).toBe(0)
				expect(await db.select().from(cliente)).toHaveLength(0)
				expect(await db.select().from(sessaoDoApp)).toHaveLength(0)
				expect(await db.select().from(jornada)).toHaveLength(0)
			})

			it('CPF conhecido com desafio sem aceite (de antes da 0074): TERMOS_DESATUALIZADOS, e o cliente fica sem aceite', async () => {
				await semearCliente()
				await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
				const desafioId = await desafioCom(CPF_CONHECIDO, CLIENTE_ID, null)
				expect(
					await codigoDo(verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {})),
				).toBe('TERMOS_DESATUALIZADOS')
				expect(await tentativas(desafioId)).toBe(0)
				const [c] = await db.select().from(cliente).where(eq(cliente.id, CLIENTE_ID))
				expect(c?.termosVersao).toBeNull()
				expect(await db.select().from(sessaoDoApp)).toHaveLength(0)
				expect(await db.select().from(jornada)).toHaveLength(0)
			})
		})

		it('o evento diz se a jornada nasceu', async () => {
			const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
			await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})
			const [evento] = await eventosDe('verificar_codigo')
			expect(evento?.dados).toMatchObject({ jornadaIniciada: true })
		})
	})
})
