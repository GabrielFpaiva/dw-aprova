import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { PRAZO_DO_ACEITE_MS } from '@lead/entities'
import { EstadoLead, SituacaoDoEnvio } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { EnvioDoLeadRepository, LeadRepository } from '@lead/repositories'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, interesse, lead, notificacao, usuario, visita } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarUnidade,
	criarVisita,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { AceitarLead } from './AceitarLead'
import { EnviarLead } from './EnviarLead'
import { RecusarLead } from './RecusarLead'

const AGORA = new Date('2026-09-30T14:00:00.000Z')
const depois = (ms: number) => new Date(AGORA.getTime() + ms)

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
const corretor: AuthenticatedUser = {
	id: CORRETOR_ID,
	email: 'corretor@dwimoveisjp.com.br',
	papel: Papel.CORRETOR,
}
const outro: AuthenticatedUser = {
	id: OUTRO_CORRETOR,
	email: 'outro@dwimoveisjp.com.br',
	papel: Papel.CORRETOR,
}
const como = (usuario: AuthenticatedUser, tx?: ExecutionContext['tx']): ExecutionContext => ({ usuario, tx })

const codigoDe = async (promessa: Promise<unknown>) => {
	try {
		await promessa
	} catch (erro) {
		return (erro as BaseError).code
	}
	return null
}

/** Espera o banco relatar uma sessão bloqueada por outra (o molde do `LeadRepository.test`). */
const alguemEsperandoTrava = async (timeoutMs = 3000): Promise<boolean> => {
	const limite = Date.now() + timeoutMs
	while (Date.now() < limite) {
		const { rows } = await db.execute<{ bloqueados: number }>(sql`
			select count(*)::int as bloqueados
			from pg_stat_activity
			where datname = current_database() and cardinality(pg_blocking_pids(pid)) > 0
		`)
		if (Number(rows[0]?.bloqueados ?? 0) > 0) return true
		await new Promise(resolve => setTimeout(resolve, 25))
	}
	return false
}

/** Um CPF válido novo a cada chamada (o `criarCliente` do suporte gera um que a entidade recusa). */
let sequencia = 100_000_000
const cpfValido = () => {
	sequencia += 7919
	const base = String(sequencia).padStart(9, '0').slice(-9).split('').map(Number)
	const digito = (numeros: number[]) => {
		const soma = numeros.reduce((total, n, i) => total + n * (numeros.length + 1 - i), 0)
		const resto = (soma * 10) % 11
		return resto === 10 ? 0 : resto
	}
	const primeiro = digito(base)
	return [...base, primeiro, digito([...base, primeiro])].join('')
}

const corretorDoCliente = async (id: string) =>
	(await db.select({ corretorId: cliente.corretorId }).from(cliente).where(eq(cliente.id, id)))[0]?.corretorId

describe('envio do lead ao corretor (task 63)', () => {
	let testBed: TestBed
	let enviar: EnviarLead
	let aceitar: AceitarLead
	let recusar: RecusarLead
	let envios: EnvioDoLeadRepository
	let leads: LeadRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
			],
			tables: TABELAS,
		})
		enviar = testBed.resolve(EnviarLead)
		aceitar = testBed.resolve(AceitarLead)
		recusar = testBed.resolve(RecusarLead)
		envios = testBed.resolve(EnvioDoLeadRepository)
		leads = testBed.resolve(LeadRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		setSystemTime(AGORA)
	})

	afterEach(() => {
		setSystemTime()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** O cliente sem corretor (o do app sem link, o que o Gerente cadastrou) e o lead dele. */
	const leadSemCorretor = async (dados: { corretorId?: string; estado?: string } = {}) => {
		const c = await criarCliente({ cpf: cpfValido(), corretorId: dados.corretorId ?? null })
		const l = await criarLead({ clienteId: c.id, estado: dados.estado ?? 'NOVO' })
		return { clienteId: c.id, leadId: l.id }
	}

	describe('EnviarLead', () => {
		it('envia o lead sem corretor ao corretor ativo, com 5 minutos de prazo', async () => {
			const { leadId } = await leadSemCorretor()

			const { envioId, expiraEm } = await enviar.execute(
				{ id: leadId, corretorId: CORRETOR_ID },
				como(gerente),
			)

			expect(expiraEm).toEqual(depois(PRAZO_DO_ACEITE_MS))
			const envio = await envios.findById(envioId)
			expect(envio?.situacao(AGORA)).toBe(SituacaoDoEnvio.AGUARDANDO)
			expect(envio?.corretorId.value).toBe(CORRETOR_ID)
			expect(envio?.enviadoPor?.value).toBe(ADMIN_ID)
		})

		it('audita com o nome do corretor e avisa o corretor com LEAD_ENVIADO', async () => {
			const { leadId, clienteId } = await leadSemCorretor()

			const { envioId } = await enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente))

			const [evento] = await eventosDe('enviar_lead')
			expect(evento).toMatchObject({
				entidade: 'lead',
				entidadeId: leadId,
				clienteId,
				autorId: ADMIN_ID,
				dados: {
					envioId,
					corretorId: CORRETOR_ID,
					corretorNome: 'Corretor de Teste',
					expiraEm: depois(PRAZO_DO_ACEITE_MS).toISOString(),
				},
			})
			const avisos = await db.select().from(notificacao)
			expect(avisos).toHaveLength(1)
			expect(avisos[0]).toMatchObject({
				destinatarioId: CORRETOR_ID,
				tipo: 'LEAD_ENVIADO',
				entidade: 'lead',
				entidadeId: leadId,
			})
			expect(avisos[0]?.descricao).toContain('5 minutos')
			expect(avisos[0]?.descricao).not.toContain('modo corretor')
		})

		/** C-5: a gerente que recebe aceita no modo corretor, e o aviso diz onde (o link leva à A02 dela). */
		it('o aviso à outra gerente diz que ela aceita no modo corretor', async () => {
			const { leadId } = await leadSemCorretor()
			await db.update(usuario).set({ papel: 'GERENTE' }).where(eq(usuario.id, OUTRO_CORRETOR))

			await enviar.execute({ id: leadId, corretorId: OUTRO_CORRETOR }, como(gerente))

			const [aviso] = await db.select().from(notificacao)
			expect(aviso?.destinatarioId).toBe(OUTRO_CORRETOR)
			expect(aviso?.descricao).toEndWith('· aceite no modo corretor')
		})

		it('só o Gerente envia', async () => {
			const { leadId } = await leadSemCorretor()
			expect(await codigoDe(enviar.execute({ id: leadId, corretorId: OUTRO_CORRETOR }, como(corretor)))).toBe(
				'NAO_AUTORIZADO',
			)
		})

		it('recusa destino que não é corretor ativo', async () => {
			const { leadId } = await leadSemCorretor()
			expect(
				await codigoDe(enviar.execute({ id: leadId, corretorId: CORRESPONDENTE_ID }, como(gerente))),
			).toBe('CORRETOR_INVALIDO')

			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			expect(await codigoDe(enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente)))).toBe(
				'CORRETOR_INVALIDO',
			)
		})

		it('lead que não existe é 404', async () => {
			expect(
				await codigoDe(
					enviar.execute(
						{ id: '0e7c9b1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d', corretorId: CORRETOR_ID },
						como(gerente),
					),
				),
			).toBe('LEAD_NAO_ENCONTRADO')
		})

		it('lead fora da fila do Gerente não se envia: encerrado sem possibilidade ou negociando', async () => {
			const encerrado = await leadSemCorretor({ estado: 'SEM_POSSIBILIDADE' })
			expect(
				await codigoDe(enviar.execute({ id: encerrado.leadId, corretorId: CORRETOR_ID }, como(gerente))),
			).toBe('LEAD_FORA_DA_FILA')

			const negociando = await leadSemCorretor({ corretorId: OUTRO_CORRETOR })
			const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
			await criarNegociacao({ clienteId: negociando.clienteId, unidadeId, corretorId: OUTRO_CORRETOR })
			expect(
				await codigoDe(enviar.execute({ id: negociando.leadId, corretorId: CORRETOR_ID }, como(gerente))),
			).toBe('LEAD_FORA_DA_FILA')
		})

		it('não envia ao corretor que já é o responsável, com cliente ou na captura', async () => {
			const doCorretor = await leadSemCorretor({ corretorId: CORRETOR_ID })
			expect(
				await codigoDe(enviar.execute({ id: doCorretor.leadId, corretorId: CORRETOR_ID }, como(gerente))),
			).toBe('JA_E_O_RESPONSAVEL')

			const capturado = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })
			expect(
				await codigoDe(enviar.execute({ id: capturado.id, corretorId: CORRETOR_ID }, como(gerente))),
			).toBe('JA_E_O_RESPONSAVEL')
		})

		/**
		 * Review da #192: o diálogo "Enviar lead" aberto sobre uma linha que saiu da lista filtrada fica com o
		 * responsável de quando abriu. O envio leva o responsável que a tela mostra, e a API recusa o que mudou.
		 */
		describe('com o responsável esperado', () => {
			it('envia quando o responsável é o que a tela mostra: sem corretor (null) ou o corretor', async () => {
				const semCorretor = await leadSemCorretor()
				await enviar.execute(
					{ id: semCorretor.leadId, corretorId: CORRETOR_ID, responsavelEsperadoId: null },
					como(gerente),
				)

				const doOutro = await leadSemCorretor({ corretorId: OUTRO_CORRETOR })
				await enviar.execute(
					{ id: doOutro.leadId, corretorId: CORRETOR_ID, responsavelEsperadoId: OUTRO_CORRETOR },
					como(gerente),
				)

				const capturado = await criarLeadDaCaptura({ responsavelId: OUTRO_CORRETOR })
				await enviar.execute(
					{ id: capturado.id, corretorId: CORRETOR_ID, responsavelEsperadoId: OUTRO_CORRETOR },
					como(gerente),
				)
				expect(await envios.ultimoDoLead(capturado.id)).not.toBeNull()
			})

			it('recusa com RESPONSAVEL_MUDOU quando o responsável não é o esperado, sem gravar', async () => {
				const ganhouCorretor = await leadSemCorretor({ corretorId: OUTRO_CORRETOR })
				expect(
					await codigoDe(
						enviar.execute(
							{ id: ganhouCorretor.leadId, corretorId: CORRETOR_ID, responsavelEsperadoId: null },
							como(gerente),
						),
					),
				).toBe('RESPONSAVEL_MUDOU')

				const perdeuCorretor = await leadSemCorretor()
				expect(
					await codigoDe(
						enviar.execute(
							{ id: perdeuCorretor.leadId, corretorId: CORRETOR_ID, responsavelEsperadoId: OUTRO_CORRETOR },
							como(gerente),
						),
					),
				).toBe('RESPONSAVEL_MUDOU')

				expect(await envios.ultimoDoLead(ganhouCorretor.leadId)).toBeNull()
				expect(await envios.ultimoDoLead(perdeuCorretor.leadId)).toBeNull()
			})

			it('o envio ao novo responsável é RESPONSAVEL_MUDOU, e não JA_E_O_RESPONSAVEL', async () => {
				const { leadId } = await leadSemCorretor({ corretorId: CORRETOR_ID })
				expect(
					await codigoDe(
						enviar.execute(
							{ id: leadId, corretorId: CORRETOR_ID, responsavelEsperadoId: null },
							como(gerente),
						),
					),
				).toBe('RESPONSAVEL_MUDOU')
			})

			it('o responsável que mudou enquanto o envio esperava a trava do lead é recusado', async () => {
				const { leadId, clienteId } = await leadSemCorretor()

				let saida: Promise<string | null> = Promise.resolve(null)
				await db.transaction(async tx => {
					await tx.execute(sql`select id from lead where id = ${leadId} for update`)
					saida = codigoDe(
						enviar.execute(
							{ id: leadId, corretorId: CORRETOR_ID, responsavelEsperadoId: null },
							como(gerente),
						),
					)
					expect(await alguemEsperandoTrava()).toBe(true)
					await tx.execute(sql`update cliente set corretor_id = ${OUTRO_CORRETOR} where id = ${clienteId}`)
				})

				expect(await saida).toBe('RESPONSAVEL_MUDOU')
				expect(await envios.ultimoDoLead(leadId)).toBeNull()
			})
		})

		it('redistribui: o lead de um corretor vai a outro', async () => {
			const { leadId } = await leadSemCorretor({ corretorId: OUTRO_CORRETOR })
			const { envioId } = await enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente))
			expect((await envios.findById(envioId))?.situacao(AGORA)).toBe(SituacaoDoEnvio.AGUARDANDO)
		})

		it('um envio vivo por lead: o segundo espera o prazo, a recusa ou o aceite', async () => {
			const { leadId } = await leadSemCorretor()
			const primeiro = await enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente))

			expect(await codigoDe(enviar.execute({ id: leadId, corretorId: OUTRO_CORRETOR }, como(gerente)))).toBe(
				'ENVIO_EM_ANDAMENTO',
			)

			setSystemTime(depois(PRAZO_DO_ACEITE_MS - 1))
			expect(await codigoDe(enviar.execute({ id: leadId, corretorId: OUTRO_CORRETOR }, como(gerente)))).toBe(
				'ENVIO_EM_ANDAMENTO',
			)

			setSystemTime(depois(PRAZO_DO_ACEITE_MS))
			const segundo = await enviar.execute({ id: leadId, corretorId: OUTRO_CORRETOR }, como(gerente))
			expect(segundo.envioId).not.toBe(primeiro.envioId)

			await recusar.execute({ id: segundo.envioId }, como(outro))
			const terceiro = await enviar.execute({ id: leadId, corretorId: OUTRO_CORRETOR }, como(gerente))
			expect(terceiro.envioId).not.toBe(segundo.envioId)
		})

		/**
		 * Review do Codex na #189: o relógio era lido antes de esperar as travas, e o envio que esperou minutos
		 * nascia com parte dos 5 minutos já gastos. A hora do envio é a de depois das travas.
		 */
		it('o envio que esperou a trava do lead conta os 5 minutos de quando saiu', async () => {
			const { leadId } = await leadSemCorretor()

			let saida: Promise<{ expiraEm: Date }> = Promise.resolve({ expiraEm: AGORA })
			await db.transaction(async tx => {
				await tx.execute(sql`select id from lead where id = ${leadId} for update`)
				saida = enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente))
				expect(await alguemEsperandoTrava()).toBe(true)
				setSystemTime(depois(3 * 60_000))
			})

			expect((await saida).expiraEm).toEqual(depois(3 * 60_000 + PRAZO_DO_ACEITE_MS))
		})

		it('dois Gerentes ao mesmo tempo: o segundo espera a trava do lead e recusa', async () => {
			const { leadId } = await leadSemCorretor()

			let segundo: Promise<string | null> = Promise.resolve(null)
			await db.transaction(async tx => {
				await enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente, tx))
				segundo = codigoDe(enviar.execute({ id: leadId, corretorId: OUTRO_CORRETOR }, como(gerente)))
				expect(await alguemEsperandoTrava()).toBe(true)
			})

			expect(await segundo).toBe('ENVIO_EM_ANDAMENTO')
			expect((await envios.ultimoDoLead(leadId))?.corretorId.value).toBe(CORRETOR_ID)
		})

		it('o envio a corretor não diz que foi aceito na hora (task 118)', async () => {
			const { leadId } = await leadSemCorretor()
			await enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente))
			const [evento] = await eventosDe('enviar_lead')
			expect(evento?.dados).not.toHaveProperty('aceitoNaHora')
			expect(evento?.dados).not.toHaveProperty('deId')
		})

		/** Task 118, D-2: a gerente que vende envia o lead a si mesma, e ele é dela na hora, sem aceite. */
		describe('a gerente a si mesma', () => {
			const paraSi = (id: string, extra: { responsavelEsperadoId?: string | null } = {}) =>
				enviar.execute({ id, corretorId: ADMIN_ID, ...extra }, como(gerente))

			it('o envio nasce aceito e a resposta é a de sempre', async () => {
				const { leadId } = await leadSemCorretor()

				const { envioId, expiraEm } = await paraSi(leadId)

				expect(expiraEm).toEqual(depois(PRAZO_DO_ACEITE_MS))
				const envio = await envios.findById(envioId)
				expect(envio?.situacao(AGORA)).toBe(SituacaoDoEnvio.ACEITO)
				expect(envio?.aceitaEm).toEqual(AGORA)
				expect(envio?.corretorId.value).toBe(ADMIN_ID)
				expect(envio?.enviadoPor?.value).toBe(ADMIN_ID)
			})

			/** Pendência `118-envio-a-outra-gerente` (C-1): ela aceita no modo corretor, com os 5 minutos de sempre. */
			it('a outra gerente ativa recebe o envio aguardando, e o cliente não muda até o aceite', async () => {
				const { leadId, clienteId } = await leadSemCorretor()
				await db.update(usuario).set({ papel: 'GERENTE' }).where(eq(usuario.id, OUTRO_CORRETOR))

				const { envioId } = await enviar.execute({ id: leadId, corretorId: OUTRO_CORRETOR }, como(gerente))

				const envio = await envios.findById(envioId)
				expect(envio?.situacao(AGORA)).toBe(SituacaoDoEnvio.AGUARDANDO)
				expect(envio?.corretorId.value).toBe(OUTRO_CORRETOR)
				expect(await corretorDoCliente(clienteId)).toBeNull()
			})

			it('a outra gerente desativada é CORRETOR_INVALIDO, sem gravar', async () => {
				const { leadId } = await leadSemCorretor()
				await db.update(usuario).set({ papel: 'GERENTE', ativo: false }).where(eq(usuario.id, OUTRO_CORRETOR))

				expect(
					await codigoDe(enviar.execute({ id: leadId, corretorId: OUTRO_CORRETOR }, como(gerente))),
				).toBe('CORRETOR_INVALIDO')
				expect(await envios.ultimoDoLead(leadId)).toBeNull()
			})

			it('a gerente desativada (o token ainda vale) não se envia', async () => {
				const { leadId } = await leadSemCorretor()
				await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, ADMIN_ID))
				expect(await codigoDe(paraSi(leadId))).toBe('CORRETOR_INVALIDO')
			})

			it('o cliente e o vivo dele passam a ela, e o evento guarda de quem era', async () => {
				const { leadId, clienteId } = await leadSemCorretor({ corretorId: OUTRO_CORRETOR })
				const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
				const vivo = await criarInteresse({
					clienteId,
					unidadeId,
					corretorId: OUTRO_CORRETOR,
					estado: 'CONTATO_REALIZADO',
				})
				const agendada = await criarVisita({
					interesseId: vivo.id,
					clienteId,
					unidadeId,
					corretorId: OUTRO_CORRETOR,
					inicioEm: new Date('2026-10-02T13:00:00Z'),
				})

				const { envioId } = await paraSi(leadId)

				expect(await corretorDoCliente(clienteId)).toBe(ADMIN_ID)
				expect((await db.select().from(interesse).where(eq(interesse.id, vivo.id)))[0]?.corretorId).toBe(
					ADMIN_ID,
				)
				expect((await db.select().from(visita).where(eq(visita.id, agendada.id)))[0]?.corretorId).toBe(
					ADMIN_ID,
				)
				expect((await envios.findById(envioId))?.situacao(AGORA)).toBe(SituacaoDoEnvio.ACEITO)
				expect((await eventosDe('enviar_lead'))[0]?.dados).toMatchObject({ deId: OUTRO_CORRETOR })
			})

			it('o lead da captura ganha a gerente como responsável', async () => {
				const capturado = await criarLeadDaCaptura({ responsavelId: OUTRO_CORRETOR })

				await paraSi(capturado.id)

				const [linha] = await db.select().from(lead).where(eq(lead.id, capturado.id))
				expect(linha?.responsavelId).toBe(ADMIN_ID)
				expect(linha?.estado).toBe('NOVO')
				expect((await eventosDe('enviar_lead'))[0]?.dados).toMatchObject({ deId: OUTRO_CORRETOR })
			})

			it('audita com aceitoNaHora e deId, e não avisa ninguém', async () => {
				const { leadId, clienteId } = await leadSemCorretor()

				const { envioId } = await paraSi(leadId)

				const [evento] = await eventosDe('enviar_lead')
				expect(evento).toMatchObject({
					entidade: 'lead',
					entidadeId: leadId,
					clienteId,
					autorId: ADMIN_ID,
					dados: {
						envioId,
						corretorId: ADMIN_ID,
						corretorNome: 'Admin Geral de Teste',
						expiraEm: depois(PRAZO_DO_ACEITE_MS).toISOString(),
						aceitoNaHora: true,
						deId: null,
					},
				})
				expect(await db.select().from(notificacao)).toHaveLength(0)
			})

			it('as recusas são as do envio a corretor, sem gravar', async () => {
				const dela = await leadSemCorretor({ corretorId: ADMIN_ID })
				expect(await codigoDe(paraSi(dela.leadId))).toBe('JA_E_O_RESPONSAVEL')
				const capturadoDela = await criarLeadDaCaptura({ responsavelId: ADMIN_ID })
				expect(await codigoDe(paraSi(capturadoDela.id))).toBe('JA_E_O_RESPONSAVEL')

				const mudou = await leadSemCorretor({ corretorId: OUTRO_CORRETOR })
				expect(await codigoDe(paraSi(mudou.leadId, { responsavelEsperadoId: null }))).toBe(
					'RESPONSAVEL_MUDOU',
				)
				expect(await corretorDoCliente(mudou.clienteId)).toBe(OUTRO_CORRETOR)

				const encerrado = await leadSemCorretor({ estado: 'SEM_POSSIBILIDADE' })
				expect(await codigoDe(paraSi(encerrado.leadId))).toBe('LEAD_FORA_DA_FILA')

				const emAndamento = await leadSemCorretor()
				await enviar.execute({ id: emAndamento.leadId, corretorId: CORRETOR_ID }, como(gerente))
				expect(await codigoDe(paraSi(emAndamento.leadId))).toBe('ENVIO_EM_ANDAMENTO')
				expect(await corretorDoCliente(emAndamento.clienteId)).toBeNull()

				for (const leadId of [dela.leadId, capturadoDela.id, mudou.leadId, encerrado.leadId]) {
					expect(await envios.ultimoDoLead(leadId)).toBeNull()
				}
			})

			/**
			 * O cliente do lead é lido sem trava, para travar na ordem (cliente → lead), e conferido de novo com o
			 * lead travado: o lead da captura que ganhou cliente enquanto o envio esperava não leva a gerente ao
			 * lugar errado (como `AceitarLead`).
			 */
			it('o lead que ganhou cliente enquanto o envio esperava a trava dele é LEAD_FORA_DA_FILA', async () => {
				const capturado = await criarLeadDaCaptura()
				const c = await criarCliente({ cpf: cpfValido(), corretorId: OUTRO_CORRETOR })

				let saida: Promise<string | null> = Promise.resolve(null)
				await db.transaction(async tx => {
					await tx.execute(sql`select id from lead where id = ${capturado.id} for update`)
					saida = codigoDe(paraSi(capturado.id))
					expect(await alguemEsperandoTrava()).toBe(true)
					await tx.execute(sql`update lead set cliente_id = ${c.id} where id = ${capturado.id}`)
				})

				expect(await saida).toBe('LEAD_FORA_DA_FILA')
				expect(await envios.ultimoDoLead(capturado.id)).toBeNull()
				expect(await corretorDoCliente(c.id)).toBe(OUTRO_CORRETOR)
			})
		})
	})

	describe('AceitarLead', () => {
		const enviado = async (dados: { corretorId?: string; para?: string } = {}) => {
			const l = await leadSemCorretor({ corretorId: dados.corretorId })
			const { envioId } = await enviar.execute(
				{ id: l.leadId, corretorId: dados.para ?? CORRETOR_ID },
				como(gerente),
			)
			return { ...l, envioId }
		}

		it('o corretor aceita dentro do prazo e vira o responsável do cliente', async () => {
			const { envioId, clienteId, leadId } = await enviado()

			setSystemTime(depois(PRAZO_DO_ACEITE_MS - 1))
			const saida = await aceitar.execute({ id: envioId }, como(corretor))

			expect(saida).toEqual({ leadId, clienteId })
			expect(await corretorDoCliente(clienteId)).toBe(CORRETOR_ID)
			expect((await envios.findById(envioId))?.situacao(depois(PRAZO_DO_ACEITE_MS * 3))).toBe(
				SituacaoDoEnvio.ACEITO,
			)
			const [evento] = await eventosDe('aceitar_lead')
			expect(evento).toMatchObject({
				entidade: 'lead',
				entidadeId: leadId,
				clienteId,
				autorId: CORRETOR_ID,
				dados: { envioId, deId: null },
			})
		})

		it('redistribuído, leva o interesse vivo do cliente e guarda de quem era', async () => {
			const { envioId, clienteId } = await enviado({ corretorId: OUTRO_CORRETOR })
			const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
			const vivo = await criarInteresse({ clienteId, unidadeId, corretorId: OUTRO_CORRETOR })

			await aceitar.execute({ id: envioId }, como(corretor))

			expect(await corretorDoCliente(clienteId)).toBe(CORRETOR_ID)
			const [linha] = await db.select().from(interesse).where(eq(interesse.id, vivo.id))
			expect(linha?.corretorId).toBe(CORRETOR_ID)
			expect((await eventosDe('aceitar_lead'))[0]?.dados).toMatchObject({ deId: OUTRO_CORRETOR })
		})

		it('o lead da captura ganha o responsável no próprio lead, sem mudar a espera', async () => {
			const capturado = await criarLeadDaCaptura()
			const { envioId } = await enviar.execute({ id: capturado.id, corretorId: CORRETOR_ID }, como(gerente))

			const saida = await aceitar.execute({ id: envioId }, como(corretor))

			expect(saida).toEqual({ leadId: capturado.id, clienteId: null })
			const [linha] = await db.select().from(lead).where(eq(lead.id, capturado.id))
			expect(linha?.responsavelId).toBe(CORRETOR_ID)
			expect(linha?.updatedAt).toEqual(capturado.updatedAt)
			expect(linha?.estado).toBe('NOVO')
		})

		it('depois do prazo responde ENVIO_EXPIRADO e não muda nada', async () => {
			const { envioId, clienteId } = await enviado()

			setSystemTime(depois(PRAZO_DO_ACEITE_MS))
			expect(await codigoDe(aceitar.execute({ id: envioId }, como(corretor)))).toBe('ENVIO_EXPIRADO')
			expect(await corretorDoCliente(clienteId)).toBeNull()
		})

		it('envio de outro corretor é 404, e o já respondido é ENVIO_JA_RESPONDIDO', async () => {
			const { envioId } = await enviado()
			expect(await codigoDe(aceitar.execute({ id: envioId }, como(outro)))).toBe('ENVIO_NAO_ENCONTRADO')

			await aceitar.execute({ id: envioId }, como(corretor))
			expect(await codigoDe(aceitar.execute({ id: envioId }, como(corretor)))).toBe('ENVIO_JA_RESPONDIDO')
			expect(await codigoDe(recusar.execute({ id: envioId }, como(corretor)))).toBe('ENVIO_JA_RESPONDIDO')
		})

		it('só o corretor aceita', async () => {
			const { envioId } = await enviado()
			expect(await codigoDe(aceitar.execute({ id: envioId }, como(gerente)))).toBe('NAO_AUTORIZADO')
		})

		it('o lead que saiu da fila no meio do prazo não se aceita', async () => {
			const encerrado = await enviado({ corretorId: OUTRO_CORRETOR })
			await db.update(lead).set({ estado: 'SEM_POSSIBILIDADE' }).where(eq(lead.id, encerrado.leadId))
			expect(await codigoDe(aceitar.execute({ id: encerrado.envioId }, como(corretor)))).toBe(
				'LEAD_FORA_DA_FILA',
			)
		})

		it('corrida com a negociação que o corretor antigo abre: o aceite espera o cliente e recusa', async () => {
			const { envioId, clienteId } = await enviado({ corretorId: OUTRO_CORRETOR })
			const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id

			let aceite: Promise<string | null> = Promise.resolve(null)
			await db.transaction(async tx => {
				// o caminho da negociação: trava o cliente e cria a negociação (IniciarNegociacao, #151)
				await tx.execute(sql`select id from cliente where id = ${clienteId} for update`)
				aceite = codigoDe(aceitar.execute({ id: envioId }, como(corretor)))
				expect(await alguemEsperandoTrava()).toBe(true)
				await criarNegociacaoNa(tx, clienteId, unidadeId)
			})

			expect(await aceite).toBe('LEAD_FORA_DA_FILA')
			expect(await corretorDoCliente(clienteId)).toBe(OUTRO_CORRETOR)
		})

		/** A negociação criada dentro da transação de fora (o `criarNegociacao` usa o `db`, e esperaria a trava). */
		async function criarNegociacaoNa(
			tx: NonNullable<ExecutionContext['tx']>,
			clienteId: string,
			unidadeId: string,
		) {
			const interesseId = crypto.randomUUID()
			await tx.execute(sql`
				insert into interesse (id, cliente_id, unidade_id, corretor_id, estado)
				values (${interesseId}, ${clienteId}, ${unidadeId}, ${OUTRO_CORRETOR}, 'CONVERTIDO')
			`)
			await tx.execute(sql`
				insert into negociacao (id, cliente_id, unidade_id, corretor_id, interesse_id, etapa)
				values (${crypto.randomUUID()}, ${clienteId}, ${unidadeId}, ${OUTRO_CORRETOR}, ${interesseId}, 'INICIADA')
			`)
		}

		it('aceite e recusa ao mesmo tempo: o segundo vê a resposta do primeiro', async () => {
			const { envioId } = await enviado()

			let recusa: Promise<string | null> = Promise.resolve(null)
			await db.transaction(async tx => {
				await aceitar.execute({ id: envioId }, como(corretor, tx))
				recusa = codigoDe(recusar.execute({ id: envioId }, como(corretor)))
				expect(await alguemEsperandoTrava()).toBe(true)
			})

			expect(await recusa).toBe('ENVIO_JA_RESPONDIDO')
		})

		/** Review do Codex na #189: o aceite que esperou as travas até depois do prazo não vale. */
		it('o aceite que começou no prazo e esperou a trava até depois dele responde ENVIO_EXPIRADO', async () => {
			const capturado = await criarLeadDaCaptura()
			const { envioId } = await enviar.execute({ id: capturado.id, corretorId: CORRETOR_ID }, como(gerente))
			setSystemTime(depois(PRAZO_DO_ACEITE_MS - 1_000))

			let aceite: Promise<string | null> = Promise.resolve(null)
			await db.transaction(async tx => {
				await tx.execute(sql`select id from lead where id = ${capturado.id} for update`)
				aceite = codigoDe(aceitar.execute({ id: envioId }, como(corretor)))
				expect(await alguemEsperandoTrava()).toBe(true)
				setSystemTime(depois(PRAZO_DO_ACEITE_MS))
			})

			expect(await aceite).toBe('ENVIO_EXPIRADO')
			expect((await db.select().from(lead).where(eq(lead.id, capturado.id)))[0]?.responsavelId).toBeNull()
		})

		/** C-2: a outra gerente aceita pelo modo corretor (papel efetivo CORRETOR, `papelReal` GERENTE, o mesmo id). */
		it('a outra gerente aceita no modo corretor e o cliente passa a ela; fora do modo, não', async () => {
			await db.update(usuario).set({ papel: 'GERENTE' }).where(eq(usuario.id, OUTRO_CORRETOR))
			const { envioId, clienteId } = await enviado({ para: OUTRO_CORRETOR })
			const comoGerente = { ...outro, papel: Papel.GERENTE }
			const noModo = { ...outro, papel: Papel.CORRETOR, papelReal: Papel.GERENTE }

			expect(await codigoDe(aceitar.execute({ id: envioId }, como(comoGerente)))).toBe('NAO_AUTORIZADO')
			await aceitar.execute({ id: envioId }, como(noModo))

			expect(await corretorDoCliente(clienteId)).toBe(OUTRO_CORRETOR)
		})

		it('a outra gerente desativada não aceita, nem no modo corretor', async () => {
			await db.update(usuario).set({ papel: 'GERENTE' }).where(eq(usuario.id, OUTRO_CORRETOR))
			const { envioId } = await enviado({ para: OUTRO_CORRETOR })
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, OUTRO_CORRETOR))
			const noModo = { ...outro, papel: Papel.CORRETOR, papelReal: Papel.GERENTE }
			expect(await codigoDe(aceitar.execute({ id: envioId }, como(noModo)))).toBe('ENVIO_NAO_ENCONTRADO')
		})

		it('o corretor desativado não aceita', async () => {
			const { envioId } = await enviado()
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			expect(await codigoDe(aceitar.execute({ id: envioId }, como(corretor)))).toBe('ENVIO_NAO_ENCONTRADO')
		})
	})

	describe('RecusarLead', () => {
		it('recusa dentro do prazo: o lead fica sem corretor, na fila do Gerente', async () => {
			const { leadId, clienteId } = await leadSemCorretor()
			const { envioId } = await enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente))

			expect(await recusar.execute({ id: envioId }, como(corretor))).toEqual({ leadId })

			expect((await envios.findById(envioId))?.situacao(AGORA)).toBe(SituacaoDoEnvio.RECUSADO)
			expect(await corretorDoCliente(clienteId)).toBeNull()
			expect((await eventosDe('recusar_lead'))[0]).toMatchObject({ entidadeId: leadId, dados: { envioId } })
			expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
		})

		it('depois do prazo não há o que recusar', async () => {
			const { leadId } = await leadSemCorretor()
			const { envioId } = await enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente))
			setSystemTime(depois(PRAZO_DO_ACEITE_MS + 1))
			expect(await codigoDe(recusar.execute({ id: envioId }, como(corretor)))).toBe('ENVIO_EXPIRADO')
		})

		it('a recusa que esperou a trava até depois do prazo responde ENVIO_EXPIRADO (review do Codex na #189)', async () => {
			const { leadId } = await leadSemCorretor()
			const { envioId } = await enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente))
			setSystemTime(depois(PRAZO_DO_ACEITE_MS - 1_000))

			let recusa: Promise<string | null> = Promise.resolve(null)
			await db.transaction(async tx => {
				await tx.execute(sql`select id from lead where id = ${leadId} for update`)
				recusa = codigoDe(recusar.execute({ id: envioId }, como(corretor)))
				expect(await alguemEsperandoTrava()).toBe(true)
				setSystemTime(depois(PRAZO_DO_ACEITE_MS))
			})

			expect(await recusa).toBe('ENVIO_EXPIRADO')
		})

		it('envio de outro corretor é 404', async () => {
			const { leadId } = await leadSemCorretor()
			const { envioId } = await enviar.execute({ id: leadId, corretorId: CORRETOR_ID }, como(gerente))
			expect(await codigoDe(recusar.execute({ id: envioId }, como(outro)))).toBe('ENVIO_NAO_ENCONTRADO')
		})
	})
})
