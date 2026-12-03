import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { DONO_DO_FOLLOW_UP } from '@followup/repositories'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { PRAZO_DO_ACEITE_MS } from '@lead/entities'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, conversa, envioDeLead, interesse, lead, pedidoTitular } from '@shared/db/drizzle/schema'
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
	criarPedidoTitular,
	criarUnidade,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { eq, sql } from 'drizzle-orm'
import { AceitarLead } from './AceitarLead'
import { EnviarLead } from './EnviarLead'
import { VincularLeadAoCliente } from './VincularLeadAoCliente'

const AGORA = new Date('2026-09-30T14:00:00.000Z')
const depois = (ms: number) => new Date(AGORA.getTime() + ms)

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
const corretor: AuthenticatedUser = {
	id: CORRETOR_ID,
	email: 'corretor@dwimoveisjp.com.br',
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

/** Espera o banco relatar uma sessão bloqueada por outra (o molde do `EnvioDoLead.test`). */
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
let sequencia = 300_000_000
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

const linhaDoLead = async (id: string) => (await db.select().from(lead).where(eq(lead.id, id)))[0]
const linhaDoCliente = async (id: string) => (await db.select().from(cliente).where(eq(cliente.id, id)))[0]

describe('VincularLeadAoCliente (task 75)', () => {
	let testBed: TestBed
	let vincular: VincularLeadAoCliente
	let enviar: EnviarLead
	let aceitar: AceitarLead

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				EQUIPE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				TITULAR_REGISTRY,
			],
			tables: TABELAS,
		})
		vincular = testBed.resolve(VincularLeadAoCliente)
		enviar = testBed.resolve(EnviarLead)
		aceitar = testBed.resolve(AceitarLead)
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

	describe('CPF sem cliente', () => {
		it('cria o cliente com o nome e o WhatsApp da captura, e o responsável da captura vira o do cliente', async () => {
			const capturado = await criarLeadDaCaptura({
				nome: 'Maria da Captura',
				telefone: '83998765432',
				responsavelId: CORRETOR_ID,
			})
			const cpf = cpfValido()

			const saida = await vincular.execute({ id: capturado.id, cpf }, como(gerente))

			expect(saida).toMatchObject({ leadId: capturado.id, clienteNovo: true, fundido: false })
			const novo = await linhaDoCliente(saida.clienteId)
			expect(novo).toMatchObject({
				cpf,
				nome: 'Maria da Captura',
				telefone: '83998765432',
				origem: 'HUB',
				corretorId: CORRETOR_ID,
			})
			expect(await linhaDoLead(capturado.id)).toMatchObject({
				clienteId: saida.clienteId,
				responsavelId: null,
				nome: 'Maria da Captura',
				estado: 'NOVO',
			})
		})

		it('audita no lead e no cliente, sem CPF, nome nem telefone', async () => {
			const capturado = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })

			const { clienteId } = await vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente))

			const [evento] = await eventosDe('vincular_lead')
			expect(evento).toMatchObject({
				entidade: 'lead',
				entidadeId: capturado.id,
				clienteId,
				autorId: ADMIN_ID,
				dados: {
					leadDaCapturaId: capturado.id,
					clienteNovo: true,
					fundido: false,
					responsavelId: CORRETOR_ID,
					corretorDoClienteId: null,
					pedidosDoTitular: 0,
					envios: 0,
				},
			})
		})

		it('os pedidos do titular do lead passam ao cliente', async () => {
			const capturado = await criarLeadDaCaptura()
			const pedido = await criarPedidoTitular({
				leadId: capturado.id,
				clienteId: null,
				registradoPor: ADMIN_ID,
			})

			const { clienteId } = await vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente))

			const [linha] = await db.select().from(pedidoTitular).where(eq(pedidoTitular.id, pedido.id))
			expect(linha).toMatchObject({ clienteId, leadId: null })
			expect((await eventosDe('vincular_lead'))[0]?.dados).toMatchObject({ pedidosDoTitular: 1 })
		})
	})

	describe('CPF de cliente sem lead', () => {
		it('o lead da captura passa a ser o dele, e o cliente sem corretor recebe o responsável com o que está vivo', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: null })
			const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
			const vivo = await criarInteresse({ clienteId: existente.id, unidadeId })
			const capturado = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })

			const saida = await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(saida).toEqual({
				leadId: capturado.id,
				clienteId: existente.id,
				clienteNovo: false,
				fundido: false,
			})
			expect((await linhaDoCliente(existente.id))?.corretorId).toBe(CORRETOR_ID)
			const [linha] = await db.select().from(interesse).where(eq(interesse.id, vivo.id))
			expect(linha?.corretorId).toBe(CORRETOR_ID)
			expect(await linhaDoLead(capturado.id)).toMatchObject({ clienteId: existente.id, responsavelId: null })
		})

		it('pela sugestão do mesmo WhatsApp, pelo id do cliente', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const capturado = await criarLeadDaCaptura()

			const saida = await vincular.execute({ id: capturado.id, clienteId: existente.id }, como(gerente))

			expect(saida).toMatchObject({ clienteId: existente.id, clienteNovo: false })
			expect((await linhaDoCliente(existente.id))?.corretorId).toBe(CORRETOR_ID)
			expect((await eventosDe('vincular_lead'))[0]?.dados).toMatchObject({
				responsavelId: null,
				corretorDoClienteId: CORRETOR_ID,
			})
		})

		it('cliente de um corretor e lead de outro: recusa, e nada muda', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: OUTRO_CORRETOR })
			const capturado = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })

			expect(await codigoDe(vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente)))).toBe(
				'CLIENTE_DE_OUTRO_CORRETOR',
			)
			expect((await linhaDoCliente(existente.id))?.corretorId).toBe(OUTRO_CORRETOR)
			expect(await linhaDoLead(capturado.id)).toMatchObject({ clienteId: null, responsavelId: CORRETOR_ID })
		})

		it('o mesmo corretor nos dois: vincula', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const capturado = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect((await linhaDoLead(capturado.id))?.clienteId).toBe(existente.id)
		})

		it('cliente que não existe pelo id é 404', async () => {
			const capturado = await criarLeadDaCaptura()
			expect(
				await codigoDe(
					vincular.execute(
						{ id: capturado.id, clienteId: '0e7c9b1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d' },
						como(gerente),
					),
				),
			).toBe('CLIENTE_NAO_ENCONTRADO')
		})
	})

	describe('CPF de cliente com lead: a fusão', () => {
		it('fica o lead do cliente sem corretor, com a origem e o contato da captura; o da captura deixa de existir', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: null })
			const capturado = await criarLeadDaCaptura({
				nome: 'Maria da Captura',
				telefone: '83998765432',
				origem: 'INSTAGRAM',
				campanha: 'lancamento',
				link: 'https://dw.com.br/contato?utm_source=instagram',
				corretorOrigemId: OUTRO_CORRETOR,
				estado: 'CONTATO_REALIZADO',
				createdAt: new Date(AGORA.getTime() - 3 * 86_400_000),
				updatedAt: new Date(AGORA.getTime() - 86_400_000),
			})
			const doCliente = await criarLead({ clienteId: existente.id, corretorOrigemId: CORRETOR_ID })

			const saida = await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(saida).toEqual({
				leadId: doCliente.id,
				clienteId: existente.id,
				clienteNovo: false,
				fundido: true,
			})
			expect(await linhaDoLead(capturado.id)).toBeUndefined()
			expect(await linhaDoLead(doCliente.id)).toMatchObject({
				clienteId: existente.id,
				origem: 'INSTAGRAM',
				campanha: 'lancamento',
				link: 'https://dw.com.br/contato?utm_source=instagram',
				corretorOrigemId: OUTRO_CORRETOR,
				nome: 'Maria da Captura',
				telefone: '83998765432',
				estado: 'CONTATO_REALIZADO',
				updatedAt: new Date(AGORA.getTime() - 86_400_000),
			})
			const [evento] = await eventosDe('vincular_lead')
			expect(evento).toMatchObject({
				entidadeId: doCliente.id,
				clienteId: existente.id,
				dados: { leadDaCapturaId: capturado.id, fundido: true, clienteNovo: false },
			})
		})

		/**
		 * Review da #194: "sem possibilidade" é decisão sobre aquele momento. A pessoa que volta pela página de
		 * contato abriu um atendimento novo; com o encerramento mantido, o lead saía da fila e ninguém a chamava.
		 */
		it('o lead do cliente encerrado sem possibilidade volta ao atendimento com a captura', async () => {
			const existente = await criarCliente({ cpf: cpfValido() })
			const doCliente = await criarLead({
				clienteId: existente.id,
				estado: 'SEM_POSSIBILIDADE',
				updatedAt: new Date(AGORA.getTime() - 30 * 86_400_000),
			})
			const capturado = await criarLeadDaCaptura({ updatedAt: new Date(AGORA.getTime() - 3_600_000) })

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(await linhaDoLead(doCliente.id)).toMatchObject({
				estado: 'NOVO',
				updatedAt: new Date(AGORA.getTime() - 3_600_000),
			})
		})

		it('os envios e os pedidos do titular da captura passam adiante', async () => {
			const existente = await criarCliente({ cpf: cpfValido() })
			const capturado = await criarLeadDaCaptura()
			const doCliente = await criarLead({ clienteId: existente.id })
			const { envioId } = await enviar.execute({ id: capturado.id, corretorId: CORRETOR_ID }, como(gerente))
			const pedido = await criarPedidoTitular({
				leadId: capturado.id,
				clienteId: null,
				registradoPor: ADMIN_ID,
			})
			setSystemTime(depois(PRAZO_DO_ACEITE_MS))

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			const [envio] = await db.select().from(envioDeLead).where(eq(envioDeLead.id, envioId))
			expect(envio?.leadId).toBe(doCliente.id)
			const [linha] = await db.select().from(pedidoTitular).where(eq(pedidoTitular.id, pedido.id))
			expect(linha).toMatchObject({ clienteId: existente.id, leadId: null })
			expect((await eventosDe('vincular_lead'))[0]?.dados).toMatchObject({ envios: 1, pedidosDoTitular: 1 })
		})

		it('a conversa do atendimento passa ao lead que fica', async () => {
			const existente = await criarCliente({ cpf: cpfValido() })
			const capturado = await criarLeadDaCaptura()
			const doCliente = await criarLead({ clienteId: existente.id })
			const conversaId = crypto.randomUUID()
			await db
				.insert(conversa)
				.values({
					id: conversaId,
					canal: 'INSTAGRAM',
					contato: '1784',
					estado: 'ENTREGUE',
					leadId: capturado.id,
				})

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			const [linha] = await db.select().from(conversa).where(eq(conversa.id, conversaId))
			expect(linha?.leadId).toBe(doCliente.id)
		})

		it('a triagem da captura vale quando é a mais recente', async () => {
			const existente = await criarCliente({ cpf: cpfValido() })
			const capturado = await criarLeadDaCaptura({
				triagem: 'NOME_SUJO',
				triagemDescricao: 'protesto',
				triadaPor: ADMIN_ID,
				triadaEm: AGORA,
			})
			const doCliente = await criarLead({
				clienteId: existente.id,
				triagem: 'NOME_LIMPO',
				triadaPor: ADMIN_ID,
				triadaEm: new Date(AGORA.getTime() - 60_000),
			})

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(await linhaDoLead(doCliente.id)).toMatchObject({
				triagem: 'NOME_SUJO',
				triagemDescricao: 'protesto',
			})
		})
	})

	/**
	 * Decisão do Pablo (30/09), review da #194: o cliente que já tem corretor segue com ele. O follow-up volta ao
	 * corretor de origem do lead (`DONO_DO_FOLLOW_UP`), e o vínculo não pode trocá-lo pelo corretor do link da
	 * captura.
	 */
	describe('cliente que já tem corretor: o follow-up não troca de dono', () => {
		const donoDoFollowUp = async (clienteId: string) =>
			(
				await db.execute<{ dono: string | null }>(
					sql`select ${DONO_DO_FOLLOW_UP} as dono from (select ${clienteId}::uuid as cliente_id) f`,
				)
			).rows[0]?.dono ?? null

		it('na fusão, a origem do lead do cliente fica inteira, mesmo com a captura mais antiga', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const doCliente = await criarLead({
				clienteId: existente.id,
				origem: 'INDICACAO',
				corretorOrigemId: null,
			})
			const capturado = await criarLeadDaCaptura({
				origem: 'INSTAGRAM',
				campanha: 'lancamento',
				corretorOrigemId: OUTRO_CORRETOR,
				createdAt: new Date(AGORA.getTime() - 3 * 86_400_000),
			})
			expect(await donoDoFollowUp(existente.id)).toBe(CORRETOR_ID)

			const saida = await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(saida.fundido).toBe(true)
			expect(await donoDoFollowUp(existente.id)).toBe(CORRETOR_ID)
			expect(await linhaDoLead(doCliente.id)).toMatchObject({
				origem: 'INDICACAO',
				campanha: null,
				corretorOrigemId: null,
			})
		})

		/**
		 * Review da #197: a fusão compara o corretor de origem com o do cliente, como o caminho sem fusão. O cliente
		 * foi transferido de Y para Z na A11, mas o lead dele ainda diz Y; chega a captura pelo link de Z. O
		 * follow-up é de Z, e a origem que fica é a da captura, que aponta para ele.
		 */
		it('na fusão, o cliente transferido de Y para Z com a captura de Z: a origem e o follow-up são de Z', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const doCliente = await criarLead({
				clienteId: existente.id,
				origem: 'INDICACAO',
				corretorOrigemId: OUTRO_CORRETOR,
				createdAt: new Date(AGORA.getTime() - 5 * 86_400_000),
			})
			const capturado = await criarLeadDaCaptura({
				origem: 'INSTAGRAM',
				campanha: 'lancamento',
				corretorOrigemId: CORRETOR_ID,
			})
			expect(await donoDoFollowUp(existente.id)).toBe(OUTRO_CORRETOR)

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(await donoDoFollowUp(existente.id)).toBe(CORRETOR_ID)
			expect(await linhaDoLead(doCliente.id)).toMatchObject({
				origem: 'INSTAGRAM',
				campanha: 'lancamento',
				corretorOrigemId: CORRETOR_ID,
			})
		})

		it('na fusão, a captura mais antiga que já é do corretor do cliente: a origem real dela fica', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const doCliente = await criarLead({
				clienteId: existente.id,
				origem: 'INDICACAO',
				corretorOrigemId: null,
			})
			const capturado = await criarLeadDaCaptura({
				origem: 'INSTAGRAM',
				campanha: 'lancamento',
				anuncio: 'video-1',
				corretorOrigemId: CORRETOR_ID,
				createdAt: new Date(AGORA.getTime() - 3 * 86_400_000),
			})

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(await linhaDoLead(doCliente.id)).toMatchObject({
				origem: 'INSTAGRAM',
				campanha: 'lancamento',
				anuncio: 'video-1',
				corretorOrigemId: CORRETOR_ID,
			})
			expect(await donoDoFollowUp(existente.id)).toBe(CORRETOR_ID)
		})

		it('na fusão, nenhuma origem aponta para o corretor do cliente: a do cliente fica, sem o corretor de origem', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const doCliente = await criarLead({
				clienteId: existente.id,
				origem: 'INDICACAO',
				corretorOrigemId: OUTRO_CORRETOR,
			})
			const capturado = await criarLeadDaCaptura({ origem: 'INSTAGRAM', corretorOrigemId: OUTRO_CORRETOR })

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(await linhaDoLead(doCliente.id)).toMatchObject({ origem: 'INDICACAO', corretorOrigemId: null })
			expect(await donoDoFollowUp(existente.id)).toBe(CORRETOR_ID)
		})

		it('no cliente sem lead, o corretor do link da captura não vira o de origem; o resto da chegada fica', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const capturado = await criarLeadDaCaptura({
				origem: 'INSTAGRAM',
				campanha: 'lancamento',
				corretorOrigemId: OUTRO_CORRETOR,
			})
			expect(await donoDoFollowUp(existente.id)).toBe(CORRETOR_ID)

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(await donoDoFollowUp(existente.id)).toBe(CORRETOR_ID)
			expect(await linhaDoLead(capturado.id)).toMatchObject({
				clienteId: existente.id,
				origem: 'INSTAGRAM',
				campanha: 'lancamento',
				corretorOrigemId: null,
			})
		})

		it('o cliente sem corretor recebe o de origem da captura (quem o trouxe)', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: null })
			const capturado = await criarLeadDaCaptura({ corretorOrigemId: OUTRO_CORRETOR })

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect((await linhaDoLead(capturado.id))?.corretorOrigemId).toBe(OUTRO_CORRETOR)
			expect(await donoDoFollowUp(existente.id)).toBe(OUTRO_CORRETOR)
		})
	})

	/**
	 * Pedido de 04/11: o lead entra sem CPF pelo "Novo lead", e o corretor que o atende completa quando o
	 * cliente passa o CPF. Só no lead dele, e só com cliente novo ou da carteira dele: o cliente de outro, ou
	 * ainda sem corretor, é `CLIENTE_FORA_DA_CARTEIRA`, sem dado nenhum, como no "Novo cliente". Sem essa
	 * trava, saber um CPF bastaria para puxar o cliente para si.
	 */
	describe('o corretor responsável vincula', () => {
		it('CPF novo: o cliente nasce na carteira dele, com o contato do lead', async () => {
			const capturado = await criarLeadDaCaptura({ nome: 'Ana do Hub', responsavelId: CORRETOR_ID })
			const cpf = cpfValido()

			const saida = await vincular.execute({ id: capturado.id, cpf }, como(corretor))

			expect(saida).toMatchObject({ leadId: capturado.id, clienteNovo: true, fundido: false })
			expect(await linhaDoCliente(saida.clienteId)).toMatchObject({
				cpf,
				nome: 'Ana do Hub',
				corretorId: CORRETOR_ID,
			})
			expect((await eventosDe('vincular_lead'))[0]?.autorId).toBe(CORRETOR_ID)
		})

		it('CPF de cliente da carteira dele: vincula', async () => {
			const meu = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const capturado = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })

			const saida = await vincular.execute({ id: capturado.id, cpf: meu.cpf }, como(corretor))

			expect(saida).toMatchObject({ clienteId: meu.id, clienteNovo: false })
		})

		it('CPF de cliente de outro corretor, ou sem corretor: CLIENTE_FORA_DA_CARTEIRA, e nada muda', async () => {
			const deOutro = await criarCliente({ cpf: cpfValido(), corretorId: OUTRO_CORRETOR })
			const deNinguem = await criarCliente({ cpf: cpfValido(), corretorId: null })
			const capturado = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })

			for (const alvo of [deOutro, deNinguem]) {
				const erro = (await erroDe(
					vincular.execute({ id: capturado.id, cpf: alvo.cpf }, como(corretor)),
				)) as BaseError
				expect(erro.code).toBe('CLIENTE_FORA_DA_CARTEIRA')
				expect(erro.publicDetails ?? {}).toEqual({})
				const id = { id: capturado.id, clienteId: alvo.id }
				expect(await codigoDe(vincular.execute(id, como(corretor)))).toBe('CLIENTE_FORA_DA_CARTEIRA')
			}
			expect(await linhaDoLead(capturado.id)).toMatchObject({ clienteId: null, responsavelId: CORRETOR_ID })
			expect((await linhaDoCliente(deNinguem.id))?.corretorId).toBeNull()
		})

		it('lead de outro corretor, sem responsável ou já com cliente: LEAD_NAO_ENCONTRADO', async () => {
			const deOutro = await criarLeadDaCaptura({ responsavelId: OUTRO_CORRETOR })
			const daFila = await criarLeadDaCaptura()
			const c = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const doCliente = await criarLead({ clienteId: c.id })

			for (const alvo of [deOutro, daFila, doCliente]) {
				expect(await codigoDe(vincular.execute({ id: alvo.id, cpf: cpfValido() }, como(corretor)))).toBe(
					'LEAD_NAO_ENCONTRADO',
				)
			}
		})
	})

	describe('recusas', () => {
		it('o CPF ou o cliente, um dos dois', async () => {
			const capturado = await criarLeadDaCaptura()
			// o ZodError da entrada, que a rota responde 400 ENTRADA_INVALIDA
			expect((await erroDe(vincular.execute({ id: capturado.id }, como(gerente)))).message).toContain(
				'Informe o CPF ou o cliente',
			)
			expect(
				(
					await erroDe(
						vincular.execute({ id: capturado.id, cpf: cpfValido(), clienteId: capturado.id }, como(gerente)),
					)
				).message,
			).toContain('Informe o CPF ou o cliente')
		})

		it('lead que não existe é 404; o que já tem cliente é LEAD_JA_VINCULADO', async () => {
			expect(
				await codigoDe(
					vincular.execute({ id: '0e7c9b1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d', cpf: cpfValido() }, como(gerente)),
				),
			).toBe('LEAD_NAO_ENCONTRADO')

			const c = await criarCliente({ cpf: cpfValido() })
			const doCliente = await criarLead({ clienteId: c.id })
			expect(await codigoDe(vincular.execute({ id: doCliente.id, cpf: cpfValido() }, como(gerente)))).toBe(
				'LEAD_JA_VINCULADO',
			)
		})

		it('lead fora da fila do Gerente (encerrado) não se vincula', async () => {
			const encerrado = await criarLeadDaCaptura({ estado: 'SEM_POSSIBILIDADE' })
			expect(await codigoDe(vincular.execute({ id: encerrado.id, cpf: cpfValido() }, como(gerente)))).toBe(
				'LEAD_FORA_DA_FILA',
			)
		})

		it('com envio aguardando resposta, no lead da captura ou no do cliente, espera', async () => {
			const capturado = await criarLeadDaCaptura()
			await enviar.execute({ id: capturado.id, corretorId: CORRETOR_ID }, como(gerente))
			expect(await codigoDe(vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente)))).toBe(
				'ENVIO_EM_ANDAMENTO',
			)

			const existente = await criarCliente({ cpf: cpfValido() })
			const doCliente = await criarLead({ clienteId: existente.id })
			const outraCaptura = await criarLeadDaCaptura()
			await enviar.execute({ id: doCliente.id, corretorId: CORRETOR_ID }, como(gerente))
			expect(
				await codigoDe(vincular.execute({ id: outraCaptura.id, cpf: existente.cpf }, como(gerente))),
			).toBe('ENVIO_EM_ANDAMENTO')
			expect((await linhaDoLead(outraCaptura.id))?.clienteId).toBeNull()
		})

		it('o cliente que negocia pode receber o lead da captura, que sai da fila com ele', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: CORRETOR_ID })
			const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
			await criarNegociacao({ clienteId: existente.id, unidadeId, corretorId: CORRETOR_ID })
			const capturado = await criarLeadDaCaptura()

			await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect((await linhaDoLead(capturado.id))?.clienteId).toBe(existente.id)
		})
	})

	describe('corridas', () => {
		it('dois Gerentes vinculando o mesmo lead: o segundo espera a trava e recusa', async () => {
			const capturado = await criarLeadDaCaptura()

			let segundo: Promise<string | null> = Promise.resolve(null)
			await db.transaction(async tx => {
				await vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente, tx))
				segundo = codigoDe(vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente)))
				expect(await alguemEsperandoTrava()).toBe(true)
			})

			expect(await segundo).toBe('LEAD_JA_VINCULADO')
			expect(await db.select().from(cliente)).toHaveLength(1)
		})

		it('o aceite que termina enquanto o vínculo espera: o vínculo relê o responsável e recusa', async () => {
			const capturado = await criarLeadDaCaptura()
			const { envioId } = await enviar.execute({ id: capturado.id, corretorId: CORRETOR_ID }, como(gerente))

			let vinculo: Promise<string | null> = Promise.resolve(null)
			await db.transaction(async tx => {
				await aceitar.execute({ id: envioId }, como(corretor, tx))
				vinculo = codigoDe(vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente)))
				expect(await alguemEsperandoTrava()).toBe(true)
			})

			expect(await vinculo).toBe('RESPONSAVEL_MUDOU')
			expect(await linhaDoLead(capturado.id)).toMatchObject({ clienteId: null, responsavelId: CORRETOR_ID })
		})

		it('o aceite que esperou o vínculo no limite do prazo (relógios de duas instâncias) não grava no lugar errado', async () => {
			const capturado = await criarLeadDaCaptura()
			const { envioId } = await enviar.execute({ id: capturado.id, corretorId: CORRETOR_ID }, como(gerente))

			let aceite: Promise<string | null> = Promise.resolve(null)
			await db.transaction(async tx => {
				setSystemTime(depois(PRAZO_DO_ACEITE_MS))
				await vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente, tx))
				// a outra instância, com o relógio um pouco atrás: o envio ainda está no prazo para ela
				setSystemTime(depois(PRAZO_DO_ACEITE_MS - 1000))
				aceite = codigoDe(aceitar.execute({ id: envioId }, como(corretor)))
				expect(await alguemEsperandoTrava()).toBe(true)
			})

			expect(await aceite).toBe('LEAD_FORA_DA_FILA')
			expect((await linhaDoLead(capturado.id))?.responsavelId).toBeNull()
		})

		it('a correção do contato do lead ao mesmo tempo (pedido, depois lead): o vínculo espera, sem deadlock', async () => {
			const capturado = await criarLeadDaCaptura()
			const pedido = await criarPedidoTitular({
				leadId: capturado.id,
				clienteId: null,
				registradoPor: ADMIN_ID,
			})

			let vinculo: Promise<{ clienteId: string }> = Promise.resolve({ clienteId: '' })
			await db.transaction(async tx => {
				// o caminho do `CorrigirDados`: trava o pedido e depois o lead
				await tx.execute(sql`select id from pedido_titular where id = ${pedido.id} for update`)
				vinculo = vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente))
				expect(await alguemEsperandoTrava()).toBe(true)
				await tx.execute(sql`select id from lead where id = ${capturado.id} for update`)
			})

			const { clienteId } = await vinculo
			const [linha] = await db.select().from(pedidoTitular).where(eq(pedidoTitular.id, pedido.id))
			expect(linha).toMatchObject({ clienteId, leadId: null })
		})

		it('o cliente que abre lead ao mesmo tempo (AbrirLead trava o cliente): o vínculo espera e funde', async () => {
			const existente = await criarCliente({ cpf: cpfValido() })
			const capturado = await criarLeadDaCaptura()
			const aberto = crypto.randomUUID()

			let vinculo: Promise<{ fundido: boolean }> = Promise.resolve({ fundido: false })
			await db.transaction(async tx => {
				await tx.execute(sql`select id from cliente where id = ${existente.id} for update`)
				await tx.execute(
					sql`insert into lead (id, cliente_id, estado) values (${aberto}, ${existente.id}, 'NOVO')`,
				)
				vinculo = vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))
				expect(await alguemEsperandoTrava()).toBe(true)
			})

			expect((await vinculo).fundido).toBe(true)
			expect(await linhaDoLead(capturado.id)).toBeUndefined()
			expect((await linhaDoLead(aberto))?.clienteId).toBe(existente.id)
		})

		it('o responsável que perde a conta enquanto o vínculo espera não fica com o cliente', async () => {
			const capturado = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })

			let vinculo: Promise<string | null> = Promise.resolve(null)
			await db.transaction(async tx => {
				// a saída do corretor: trava o usuário e passa a carteira (aqui, o lead da captura) a outro
				await tx.execute(sql`select id from usuario where id = ${CORRETOR_ID} for update`)
				await tx.execute(sql`update lead set responsavel_id = ${OUTRO_CORRETOR} where id = ${capturado.id}`)
				await tx.execute(sql`update usuario set ativo = false where id = ${CORRETOR_ID}`)
				vinculo = codigoDe(vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente)))
				expect(await alguemEsperandoTrava()).toBe(true)
			})

			expect(await vinculo).toBe('RESPONSAVEL_MUDOU')
			expect((await linhaDoLead(capturado.id))?.clienteId).toBeNull()
		})
	})

	describe('responsável gerente (task 118)', () => {
		it('lead da captura com a gerente ativa como responsável vincula, e o cliente fica com ela', async () => {
			const capturado = await criarLeadDaCaptura({ responsavelId: ADMIN_ID })

			const saida = await vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente))

			expect(saida).toMatchObject({ leadId: capturado.id, clienteNovo: true, fundido: false })
			expect(await linhaDoCliente(saida.clienteId)).toMatchObject({ corretorId: ADMIN_ID })
		})

		it('cliente existente sem corretor: a carteira e o interesse vivo passam à gerente responsável', async () => {
			const existente = await criarCliente({ cpf: cpfValido(), corretorId: null })
			const unidadeId = (await criarUnidade((await criarEmpreendimento()).id)).id
			const vivo = await criarInteresse({ clienteId: existente.id, unidadeId })
			const capturado = await criarLeadDaCaptura({ responsavelId: ADMIN_ID })

			const saida = await vincular.execute({ id: capturado.id, cpf: existente.cpf }, como(gerente))

			expect(saida).toMatchObject({ clienteId: existente.id, clienteNovo: false, fundido: false })
			expect((await linhaDoCliente(existente.id))?.corretorId).toBe(ADMIN_ID)
			const [linha] = await db.select().from(interesse).where(eq(interesse.id, vivo.id))
			expect(linha?.corretorId).toBe(ADMIN_ID)
		})

		it('com a gerente inativa como responsável: RESPONSAVEL_MUDOU, e nada muda', async () => {
			const capturado = await criarLeadDaCaptura({ responsavelId: ADMIN_ID })
			await db.execute(sql`update usuario set ativo = false where id = ${ADMIN_ID}`)

			expect(await codigoDe(vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(gerente)))).toBe(
				'RESPONSAVEL_MUDOU',
			)
			expect((await linhaDoLead(capturado.id))?.clienteId).toBeNull()
		})
	})

	it('o correspondente não vincula', async () => {
		const capturado = await criarLeadDaCaptura()
		const correspondente: AuthenticatedUser = {
			id: CORRESPONDENTE_ID,
			email: 'c@dw.com',
			papel: Papel.CORRESPONDENTE,
		}
		expect(
			await codigoDe(vincular.execute({ id: capturado.id, cpf: cpfValido() }, como(correspondente))),
		).toBe('NAO_AUTORIZADO')
	})
})
