import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { leadsDoCorretor } from '@hub/repositories/DrizzleLeiturasDoCorretor'
import { EstadoJornada } from '@jornada/enums'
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
	consentimento: true,
	...extra,
})

/**
 * O "Novo lead" da B01 (task 18, decisão do Gabriel em 30/09): enquanto o app do cliente não existe,
 * a pessoa entra pelo Hub. O lead aponta para um cliente (spec cliente-e-lead: uma pessoa só, que nasce
 * no CPF), então o cadastro cria os dois, na carteira de quem cadastra, numa transação.
 *
 * Com o bureau configurado (`BUREAU_MOCK_REGISTRY`), o cadastro analisa o crédito sozinho, depois do
 * commit (decisão do Gabriel, 30/09). Os testes gerais usam o bureau que reprova, que deixa o lead em
 * `NOVO` na fila; a análise tem o seu bloco.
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

	it('cria o cliente do Hub na carteira de quem cadastra e o lead dele em NOVO', async () => {
		const { clienteId, leadId } = await usecase.execute(pedido(), corretor)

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
	})

	it('o e-mail é opcional', async () => {
		const { clienteId } = await usecase.execute(pedido({ email: undefined }), corretor)

		expect((await clientes.findById(clienteId))?.email).toBeNull()
	})

	/**
	 * A análise de crédito automática (decisão do Gabriel, 30/09): o corretor declara a autorização no
	 * diálogo, o cadastro grava e confirma, e só então o bureau é consultado, pelo mesmo caminho do app
	 * (`ConsultarCredito` + `AplicarResultadoDeCredito`).
	 */
	describe('análise de crédito automática', () => {
		it('aprovado: a jornada segue e o lead é liberado em nome de quem cadastrou', async () => {
			bureau.cenario = 'LIBERA'

			const saida = await usecase.execute(pedido(), corretor)

			expect(saida.credito).toBe('LIBERADO')
			expect((await jornadas.findByClienteId(saida.clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
			const liberado = await leads.findByClienteId(saida.clienteId)
			expect(liberado?.estado).toBe(EstadoLead.RECUPERADO)
			expect(liberado?.motivoLiberacao).toBe('Crédito aprovado na consulta')
			expect(liberado?.liberadoPor?.value).toBe(CORRETOR_ID)
		})

		it('reprovado: o lead fica na fila, com o motivo à vista', async () => {
			const saida = await usecase.execute(pedido(), corretor)

			expect(saida.credito).toBe('BLOQUEADO')
			expect((await jornadas.findByClienteId(saida.clienteId))?.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
			const [naFila] = (await leadsDoCorretor(CORRETOR_ID)).leads
			expect(naFila).toMatchObject({ estado: 'NOVO', motivoDoBloqueio: 'Crédito reprovado na consulta' })
		})

		it('bureau fora do ar: o lead fica com a consulta pendente, e o cadastro vale', async () => {
			bureau.cenario = 'FALHA'

			const saida = await usecase.execute(pedido(), corretor)

			expect(saida.credito).toBe('PENDENTE')
			expect((await jornadas.findByClienteId(saida.clienteId))?.estado).toBe(EstadoJornada.CPF_INFORMADO)
			const [naFila] = (await leadsDoCorretor(CORRETOR_ID)).leads
			expect(naFila).toMatchObject({ estado: 'NOVO', creditoPendente: true })
		})

		it('a consulta ao bureau acontece com o cadastro já confirmado, fora da transação', async () => {
			let leadsVisiveisNoBureau = -1
			const original = bureau.consultar.bind(bureau)
			bureau.consultar = async cpf => {
				// `db` é outra conexão: só vê o que já foi confirmado
				leadsVisiveisNoBureau = (await db.select().from(lead)).length
				return original(cpf)
			}
			try {
				await usecase.execute(pedido(), corretor)
			} finally {
				bureau.consultar = original
			}

			expect(leadsVisiveisNoBureau).toBe(1)
		})

		it('a autorização declarada vai para a consulta e para a auditoria do cadastro', async () => {
			const { clienteId } = await usecase.execute(pedido(), corretor)

			const [consulta] = await db.select().from(consultaSerasa)
			expect(consulta).toMatchObject({ consentimento: true, autorId: CORRETOR_ID })
			const [evento] = await eventosDe('cadastrar_lead_pelo_hub')
			expect(evento).toMatchObject({ autorId: CORRETOR_ID, clienteId, dados: { consentimento: true } })
		})

		it('sem a autorização declarada, nada é cadastrado nem consultado', async () => {
			for (const semAutorizacao of [{ consentimento: undefined }, { consentimento: false }]) {
				expect(await erroDe(usecase.execute(pedido(semAutorizacao), corretor))).toBeInstanceOf(ZodError)
			}
			expect(await db.select().from(cliente)).toHaveLength(0)
			expect(bureau.consultados).toHaveLength(0)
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
		const { leadId } = await usecase.execute(
			pedido({ origem: OrigemDoLead.INDICACAO, observacao: 'Indicada pela Ana, quer 2 quartos' }),
			corretor,
		)
		const semNada = await usecase.execute(pedido({ cpf: '15350946056', nome: 'Outra Pessoa' }), corretor)

		const gravados = await db.select().from(lead)
		const doPrimeiro = gravados.find(l => l.id === leadId)
		const doSegundo = gravados.find(l => l.id === semNada.leadId)
		expect([doPrimeiro?.origem, doPrimeiro?.observacao]).toEqual([
			OrigemDoLead.INDICACAO,
			'Indicada pela Ana, quer 2 quartos',
		])
		expect([doSegundo?.origem, doSegundo?.observacao]).toEqual([null, null])

		const linha = (await leadsDoCorretor(CORRETOR_ID)).leads.find(l => l.id === leadId)
		expect(linha).toMatchObject({
			origem: OrigemDoLead.INDICACAO,
			observacao: 'Indicada pela Ana, quer 2 quartos',
		})
	})

	it('aparece na B02 de quem cadastrou, e só na dele', async () => {
		const { leadId } = await usecase.execute(pedido(), corretor)

		const meus = await leadsDoCorretor(CORRETOR_ID)
		expect(meus.leads.map(l => l.id)).toEqual([leadId])
		expect(meus.leads[0]).toMatchObject({ cliente: 'Marcos Vieira', estado: 'NOVO', podeLiberar: true })
		expect(meus.contagem.NOVO).toBe(1)
		expect((await leadsDoCorretor(OUTRO_CORRETOR)).leads).toHaveLength(0)
	})

	/** O lead do Hub segue o fluxo que já existe: liberar recupera o lead e não há jornada a destravar. */
	it('segue o fluxo do lead: o corretor libera a continuação', async () => {
		const { leadId } = await usecase.execute(pedido(), corretor)

		const { estado } = await liberar.execute({ id: leadId, motivo: 'Conversamos por telefone' }, corretor)

		expect(estado).toBe(EstadoLead.RECUPERADO)
	})

	it('deixa um evento de auditoria no cliente, sem CPF, nome, telefone nem e-mail', async () => {
		const { clienteId, leadId } = await usecase.execute(pedido(), corretor)

		const eventos = await eventosDe('cadastrar_lead_pelo_hub')
		expect(eventos).toHaveLength(1)
		expect(eventos[0]).toMatchObject({
			autorId: CORRETOR_ID,
			entidade: 'lead',
			entidadeId: leadId,
			clienteId,
			dados: { estado: EstadoLead.NOVO, corretorId: CORRETOR_ID, consentimento: true },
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
			const { clienteId } = await usecase.execute(pedido(), corretor)

			const erro = (await erroDe(usecase.execute(pedido({ nome: 'Outro Nome' }), corretor))) as BaseError

			expect(erro.code).toBe('CLIENTE_JA_CADASTRADO')
			expect(erro.publicDetails).toEqual({ clienteId })
			expect(await db.select().from(cliente)).toHaveLength(1)
			expect(await db.select().from(lead)).toHaveLength(1)
			expect(await eventosDe('cadastrar_lead_pelo_hub')).toHaveLength(1)
		})

		it('na carteira de outro corretor: CLIENTE_FORA_DA_CARTEIRA, sem dado nenhum', async () => {
			await usecase.execute(pedido(), corretor)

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
	 * Decisão do Gabriel (30/09): o Gerente também cadastra lead, como cadastra cliente na B14 desde 28/09.
	 * O lead vai para o corretor do `EscolherCorretor` (o de menos clientes em atendimento), e sem
	 * corretor ativo o cadastro é recusado: o cliente não nasce sem corretor.
	 */
	describe('o Gerente cadastra', () => {
		it('o lead vai para o corretor com menos clientes em atendimento', async () => {
			// o lead aberto conta como atendimento: o corretor de teste fica com um
			await usecase.execute(pedido({ cpf: '390.533.447-05' }), corretor)

			const { clienteId, leadId } = await usecase.execute(pedido(), gerente)

			const salvo = await clientes.findById(clienteId)
			expect(salvo?.corretorId?.value).toBe(OUTRO_CORRETOR)
			expect(salvo?.origem).toBe('HUB')
			expect((await leads.findByClienteId(clienteId))?.id.value).toBe(leadId)
			expect((await leadsDoCorretor(OUTRO_CORRETOR)).leads.map(l => l.id)).toEqual([leadId])
		})

		it('sem corretor ativo, é recusado e nada é gravado', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.papel, Papel.CORRETOR))

			expect((await erroDe(usecase.execute(pedido(), gerente))).code).toBe('SEM_CORRETOR_ATIVO')
			expect(await db.select().from(cliente)).toHaveLength(0)
			expect(await db.select().from(lead)).toHaveLength(0)
		})

		it('CPF já cadastrado em qualquer carteira leva o id: o Gerente vê todos os clientes', async () => {
			const { clienteId } = await usecase.execute(pedido(), outroCorretor)

			const erro = (await erroDe(usecase.execute(pedido(), gerente))) as BaseError

			expect(erro.code).toBe('CLIENTE_JA_CADASTRADO')
			expect(erro.publicDetails).toEqual({ clienteId })
		})

		it('audita o Gerente como autor e o corretor que recebeu o lead', async () => {
			const { clienteId } = await usecase.execute(pedido(), gerente)
			const corretorId = (await clientes.findById(clienteId))?.corretorId?.value

			const [evento] = await eventosDe('cadastrar_lead_pelo_hub')
			expect(evento?.autorId).toBe(ADMIN_ID)
			expect(evento?.dados).toEqual({ estado: EstadoLead.NOVO, corretorId, consentimento: true })
		})
	})

	describe('quem cadastra', () => {
		it('o correspondente não cadastra lead', async () => {
			expect((await erroDe(usecase.execute(pedido(), correspondente))).code).toBe('NAO_AUTORIZADO')
		})
	})
})
