import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { leadsDoCorretor } from '@hub/repositories/DrizzleLeiturasDoCorretor'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { EstadoLead, OrigemDoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { cliente, consultaSerasa, lead, usuario } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import {
	ADMIN_ID,
	BUREAU_MOCK_REGISTRY,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { ZodError } from 'zod'
import { CadastrarLeadPeloHub } from './CadastrarLeadPeloHub'
import { LiberarContinuacao } from './LiberarContinuacao'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

const pedido = (extra: Record<string, unknown> = {}) => ({
	nome: '  Marcos Vieira ',
	cpf: '529.982.247-25',
	telefone: '(83) 9 9876-5432',
	email: 'Marcos@Exemplo.com',
	primeiroImovel: false,
	...extra,
})

/**
 * O "Novo lead" da B01 (task 18, decisão do Gabriel em 30/09): enquanto o app do cliente não existe,
 * a pessoa entra pelo Hub. O lead aponta para um cliente (spec cliente-e-lead: uma pessoa só, que nasce
 * no CPF), então o cadastro cria os dois, na carteira de quem cadastra, numa transação.
 *
 * O bureau fica configurado (`BUREAU_MOCK_REGISTRY`), e reprovando, para provar que o cadastro não o
 * chama mais (task 58).
 */
describe('CadastrarLeadPeloHub', () => {
	let bed: TestBed
	let usecase: CadastrarLeadPeloHub
	let liberar: LiberarContinuacao
	let clientes: ClienteRepository
	let leads: LeadRepository
	let jornadas: JornadaRepository
	let bureau: MockConsultaCreditoProvider

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
				JORNADA_REGISTRY,
				CREDITO_REGISTRY,
				BUREAU_MOCK_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = bed.resolve(CadastrarLeadPeloHub)
		liberar = bed.resolve(LiberarContinuacao)
		clientes = bed.resolve(ClienteRepository)
		leads = bed.resolve(LeadRepository)
		jornadas = bed.resolve(JornadaRepository)
		bureau = bed.resolve(ConsultaCreditoProvider)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bureau.cenario = 'BLOQUEIA'
		bureau.consultados.length = 0
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	/** O cadastro com CPF: o cliente nasce junto, e o id dele vem sempre. */
	const comCpf = async (...args: Parameters<CadastrarLeadPeloHub['execute']>) => {
		const saida = await usecase.execute(...args)
		return { ...saida, clienteId: saida.clienteId as string }
	}

	it('cria o cliente do Hub na carteira de quem cadastra e o lead dele em NOVO', async () => {
		const { clienteId, leadId } = await comCpf(pedido(), corretor)

		const salvo = await clientes.findById(clienteId)
		expect(salvo?.corretorId?.value).toBe(CORRETOR_ID)
		expect(salvo?.origem).toBe('HUB')
		expect(salvo?.nome).toBe('Marcos Vieira')
		expect(salvo?.cpf.value).toBe('52998224725')
		expect(salvo?.telefone).toBe('83998765432')
		expect(salvo?.email).toBe('marcos@exemplo.com')
		const aberto = await leads.findByClienteId(clienteId)
		expect(aberto?.id.value).toBe(leadId)
		expect(aberto?.estado).toBe(EstadoLead.NOVO)
		// task 60: quem cadastra é o corretor de origem
		expect(aberto?.corretorOrigemId?.value).toBe(CORRETOR_ID)
	})

	/** Task 84 (reunião de 08/10): o "Novo lead" também cadastra o cliente, então pergunta o primeiro imóvel. */
	it('grava a resposta do primeiro imóvel no cliente', async () => {
		const nao = await comCpf(pedido(), corretor)
		const sim = await comCpf(pedido({ cpf: '15350946056', primeiroImovel: true }), corretor)

		expect((await clientes.findById(nao.clienteId))?.primeiroImovel).toBe(false)
		expect((await clientes.findById(sim.clienteId))?.primeiroImovel).toBe(true)
	})

	it('sem a resposta do primeiro imóvel, ou com uma que não é sim ou não, recusa e não cadastra', async () => {
		const { primeiroImovel: _, ...semResposta } = pedido()
		expect(await erroDe(usecase.execute(semResposta, corretor))).toBeInstanceOf(ZodError)
		expect(await erroDe(usecase.execute(pedido({ primeiroImovel: 'sim' }), corretor))).toBeInstanceOf(
			ZodError,
		)
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('o e-mail é opcional', async () => {
		const { clienteId } = await comCpf(pedido({ email: undefined }), corretor)

		expect((await clientes.findById(clienteId))?.email).toBeNull()
	})

	/**
	 * O Serasa saiu do fluxo (task 58, decisão 2 da supertask de 29/09): o cadastro não consulta o
	 * crédito nem com o bureau configurado, não inicia jornada e não pede a autorização da consulta.
	 * O `consentimento` que o site de antes ainda manda é aceito e ignorado.
	 */
	describe('sem análise de crédito', () => {
		it('com o bureau configurado, não consulta, não inicia jornada e responde credito null', async () => {
			bureau.cenario = 'LIBERA'

			const saida = await comCpf(pedido(), corretor)

			expect(saida.credito).toBeNull()
			expect(bureau.consultados).toHaveLength(0)
			expect(await db.select().from(consultaSerasa)).toHaveLength(0)
			expect(await jornadas.findByClienteId(saida.clienteId)).toBeNull()
			expect((await leads.findByClienteId(saida.clienteId))?.estado).toBe(EstadoLead.NOVO)
		})

		it('cadastra sem o consentimento; o que o site de antes manda é aceito e não vai à auditoria', async () => {
			const semNada = await comCpf(pedido({ consentimento: undefined }), corretor)
			const comOAntigo = await comCpf(pedido({ cpf: '15350946056', consentimento: true }), corretor)

			expect(await leads.findByClienteId(semNada.clienteId)).not.toBeNull()
			expect(await leads.findByClienteId(comOAntigo.clienteId)).not.toBeNull()
			for (const evento of await eventosDe('cadastrar_lead_pelo_hub')) {
				expect(evento.dados).not.toHaveProperty('consentimento')
			}
		})

		/** Review da #183: sem jornada não há o que liberar, e a B02 não oferece o botão. */
		it('na B02, o lead novo não fica com crédito pendente nem com o que liberar', async () => {
			await comCpf(pedido(), corretor)

			const [naFila] = (await leadsDoCorretor(new Date(), CORRETOR_ID)).leads
			expect(naFila).toMatchObject({ estado: 'NOVO', motivoDoBloqueio: null, podeLiberar: false })
		})
	})

	it('nome em branco, CPF inválido, telefone sem DDD e e-mail sem domínio são recusados pelo schema', async () => {
		for (const errado of [
			{ nome: '  ' },
			{ nome: 'x'.repeat(121) },
			{ cpf: '111.111.111-11' },
			{ telefone: '99876-543' },
			{ email: 'marcos@' },
			{ origem: 'TIKTOK' },
			{ observacao: 'x'.repeat(501) },
		]) {
			expect(await erroDe(usecase.execute(pedido(errado), corretor))).toBeInstanceOf(ZodError)
		}
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('guarda a origem e a observação, que são opcionais, e mostra a origem na B02', async () => {
		const { leadId } = await comCpf(
			pedido({ origem: OrigemDoLead.INDICACAO, observacao: 'Indicada pela Ana, quer 2 quartos' }),
			corretor,
		)
		const semNada = await comCpf(pedido({ cpf: '15350946056', nome: 'Outra Pessoa' }), corretor)

		const gravados = await db.select().from(lead)
		const doPrimeiro = gravados.find(l => l.id === leadId)
		const doSegundo = gravados.find(l => l.id === semNada.leadId)
		expect([doPrimeiro?.origem, doPrimeiro?.observacao]).toEqual([
			OrigemDoLead.INDICACAO,
			'Indicada pela Ana, quer 2 quartos',
		])
		expect([doSegundo?.origem, doSegundo?.observacao]).toEqual([null, null])

		const linha = (await leadsDoCorretor(new Date(), CORRETOR_ID)).leads.find(l => l.id === leadId)
		expect(linha).toMatchObject({
			origem: OrigemDoLead.INDICACAO,
			observacao: 'Indicada pela Ana, quer 2 quartos',
		})
	})

	it('aparece na B02 de quem cadastrou, e só na dele', async () => {
		const { leadId } = await comCpf(pedido(), corretor)

		const meus = await leadsDoCorretor(new Date(), CORRETOR_ID)
		expect(meus.leads.map(l => l.id)).toEqual([leadId])
		expect(meus.leads[0]).toMatchObject({ cliente: 'Marcos Vieira', estado: 'NOVO', podeLiberar: false })
		expect(meus.contagem.NOVO).toBe(1)
		expect((await leadsDoCorretor(new Date(), OUTRO_CORRETOR)).leads).toHaveLength(0)
	})

	/**
	 * Review da #183: desde a task 60 o lead vivo não segura a negociação, e o cliente do Hub não tem
	 * jornada a destravar. Liberar não tem o que fazer, e diz isso; o lead segue na fila.
	 */
	it('liberar o lead do Hub responde que não há o que liberar, e o lead fica como estava', async () => {
		const { leadId } = await comCpf(pedido(), corretor)

		const erro = await erroDe(liberar.execute({ id: leadId, motivo: 'Conversamos por telefone' }, corretor))

		expect((erro as BaseError).code).toBe('NADA_A_LIBERAR')
		expect((await leads.findByIdNoEscopo(leadId))?.estado).toBe(EstadoLead.NOVO)
	})

	it('deixa um evento de auditoria no cliente, sem CPF, nome, telefone nem e-mail', async () => {
		const { clienteId, leadId } = await comCpf(pedido(), corretor)

		const eventos = await eventosDe('cadastrar_lead_pelo_hub')
		expect(eventos).toHaveLength(1)
		expect(eventos[0]).toMatchObject({
			autorId: CORRETOR_ID,
			entidade: 'lead',
			entidadeId: leadId,
			clienteId,
			dados: { estado: EstadoLead.NOVO, corretorId: CORRETOR_ID },
		})
		const gravado = JSON.stringify(eventos[0]?.dados)
		for (const pessoal of ['52998224725', 'Marcos', '83998765432', 'exemplo.com', 'origem', 'observacao']) {
			expect(gravado).not.toContain(pessoal)
		}
	})

	/**
	 * CPF repetido com o alcance de quem cadastra, como a 1C decidiu para o `CadastrarCliente`: da
	 * carteira dele, o id para a tela abrir o cliente; de outra (ou de ninguém), nada além do código.
	 */
	describe('CPF já cadastrado', () => {
		it('na carteira de quem cadastra: CLIENTE_JA_CADASTRADO com o id, e nada novo gravado', async () => {
			const { clienteId } = await comCpf(pedido(), corretor)

			const erro = (await erroDe(usecase.execute(pedido({ nome: 'Outro Nome' }), corretor))) as BaseError

			expect(erro.code).toBe('CLIENTE_JA_CADASTRADO')
			expect(erro.publicDetails).toEqual({ clienteId })
			expect(await db.select().from(cliente)).toHaveLength(1)
			expect(await db.select().from(lead)).toHaveLength(1)
			expect(await eventosDe('cadastrar_lead_pelo_hub')).toHaveLength(1)
		})

		it('na carteira de outro corretor: CLIENTE_FORA_DA_CARTEIRA, sem dado nenhum', async () => {
			await comCpf(pedido(), corretor)

			const erro = (await erroDe(usecase.execute(pedido(), outroCorretor))) as BaseError

			expect(erro.code).toBe('CLIENTE_FORA_DA_CARTEIRA')
			expect(erro.publicDetails).toBeUndefined()
			expect(erro.details).toBeUndefined()
		})

		it('cliente ainda sem corretor também está fora da carteira', async () => {
			await criarCliente({ cpf: '52998224725', corretorId: null })

			const erro = (await erroDe(usecase.execute(pedido(), corretor))) as BaseError

			expect(erro.code).toBe('CLIENTE_FORA_DA_CARTEIRA')
			expect(erro.publicDetails).toBeUndefined()
			expect(await db.select().from(lead)).toHaveLength(0)
		})

		it('dois cadastros simultâneos do mesmo CPF: um entra, o outro recebe o id de quem entrou', async () => {
			const resultados = await Promise.allSettled([
				usecase.execute(pedido(), corretor),
				usecase.execute(pedido({ nome: 'Concorrente' }), corretor),
			])

			const entrou = resultados.find(r => r.status === 'fulfilled') as
				| PromiseFulfilledResult<{ clienteId: string }>
				| undefined
			const recusa = resultados.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined
			const erro = recusa?.reason as BaseError | undefined
			expect(entrou).toBeDefined()
			expect(erro?.code).toBe('CLIENTE_JA_CADASTRADO')
			expect(erro?.publicDetails).toEqual({ clienteId: entrou?.value.clienteId ?? '' })
			expect(await db.select().from(cliente)).toHaveLength(1)
			expect(await db.select().from(lead)).toHaveLength(1)
		})
	})

	/**
	 * Decisão do Gabriel (30/09): o Gerente também cadastra lead. Desde a task 60 o lead dele fica na fila
	 * do Gerente, com o cliente sem corretor, até a atribuição (task 63): o `EscolherCorretor`, que o
	 * mandava ao de menos clientes, acabou.
	 */
	describe('o Gerente cadastra', () => {
		it('o cliente fica sem corretor e o lead, sem corretor de origem, fora da B02 de todos', async () => {
			const { clienteId, leadId } = await comCpf(pedido(), gerente)

			const salvo = await clientes.findById(clienteId)
			expect(salvo?.corretorId).toBeNull()
			expect(salvo?.origem).toBe('HUB')
			const aberto = await leads.findByClienteId(clienteId)
			expect(aberto?.id.value).toBe(leadId)
			expect(aberto?.corretorOrigemId).toBeNull()
			expect((await leadsDoCorretor(new Date(), CORRETOR_ID)).leads).toHaveLength(0)
			expect((await leadsDoCorretor(new Date(), OUTRO_CORRETOR)).leads).toHaveLength(0)
		})

		it('sem corretor ativo, cadastra do mesmo jeito', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.papel, Papel.CORRETOR))

			await comCpf(pedido(), gerente)

			expect(await db.select().from(lead)).toHaveLength(1)
		})

		it('CPF já cadastrado em qualquer carteira leva o id: o Gerente vê todos os clientes', async () => {
			const { clienteId } = await comCpf(pedido(), outroCorretor)

			const erro = (await erroDe(usecase.execute(pedido(), gerente))) as BaseError

			expect(erro.code).toBe('CLIENTE_JA_CADASTRADO')
			expect(erro.publicDetails).toEqual({ clienteId })
		})

		it('audita o Gerente como autor, sem corretor', async () => {
			await comCpf(pedido(), gerente)

			const [evento] = await eventosDe('cadastrar_lead_pelo_hub')
			expect(evento?.autorId).toBe(ADMIN_ID)
			expect(evento?.dados).toEqual({ estado: EstadoLead.NOVO, corretorId: null })
		})
	})

	/**
	 * Pedido da corretora em 04/11: no primeiro contato o cliente só deixa nome e WhatsApp. Sem CPF não há
	 * cliente, e o lead nasce como o da captura; o CPF entra depois pelo vínculo.
	 */
	describe('sem CPF', () => {
		const semCpf = (extra: Record<string, unknown> = {}) => {
			const { cpf: _, email: __, primeiroImovel: ___, ...resto } = pedido(extra)
			return resto
		}

		it('o corretor cadastra: lead sem cliente, com o contato, e ele como responsável e de origem', async () => {
			const saida = await usecase.execute(
				semCpf({ origem: OrigemDoLead.INDICACAO, observacao: 'Quer 2 quartos' }),
				corretor,
			)

			expect(saida.clienteId).toBeNull()
			expect(await db.select().from(cliente)).toHaveLength(0)
			const [linha] = await db.select().from(lead).where(eq(lead.id, saida.leadId))
			expect(linha).toMatchObject({
				clienteId: null,
				nome: 'Marcos Vieira',
				telefone: '83998765432',
				estado: 'NOVO',
				origem: OrigemDoLead.INDICACAO,
				observacao: 'Quer 2 quartos',
				responsavelId: CORRETOR_ID,
				corretorOrigemId: CORRETOR_ID,
			})
			const meus = await leadsDoCorretor(new Date(), CORRETOR_ID)
			expect(meus.leads.map(l => [l.id, l.cliente, l.telefone])).toEqual([
				[saida.leadId, 'Marcos Vieira', '83998765432'],
			])
		})

		it('o Gerente cadastra: o lead fica sem responsável, na fila dele', async () => {
			const { leadId } = await usecase.execute(semCpf(), gerente)

			const [linha] = await db.select().from(lead).where(eq(lead.id, leadId))
			expect(linha).toMatchObject({ clienteId: null, responsavelId: null, corretorOrigemId: null })
			expect((await leadsDoCorretor(new Date(), CORRETOR_ID)).leads).toHaveLength(0)
		})

		it('o primeiro imóvel só é exigido com CPF', async () => {
			const { primeiroImovel: _, ...comCpfSemResposta } = pedido()
			expect(await erroDe(usecase.execute(comCpfSemResposta, corretor))).toBeInstanceOf(ZodError)
			expect((await usecase.execute(semCpf(), corretor)).leadId).toBeString()
		})

		it('o mesmo WhatsApp já na fila sem CPF: TELEFONE_DE_OUTRO_LEAD, e nada novo gravado', async () => {
			await usecase.execute(semCpf(), gerente)

			expect((await erroDe(usecase.execute(semCpf(), corretor))).code).toBe('TELEFONE_DE_OUTRO_LEAD')
			expect(await db.select().from(lead)).toHaveLength(1)
		})

		it('audita sem nome nem telefone', async () => {
			const { leadId } = await usecase.execute(semCpf(), corretor)

			const [evento] = await eventosDe('cadastrar_lead_pelo_hub')
			expect(evento).toMatchObject({
				entidadeId: leadId,
				clienteId: null,
				dados: { estado: EstadoLead.NOVO, corretorId: CORRETOR_ID },
			})
			const gravado = JSON.stringify(evento?.dados)
			for (const pessoal of ['Marcos', '83998765432']) expect(gravado).not.toContain(pessoal)
		})
	})

	describe('quem cadastra', () => {
		it('o correspondente não cadastra lead', async () => {
			expect((await erroDe(usecase.execute(pedido(), correspondente))).code).toBe('NAO_AUTORIZADO')
		})
	})
})
