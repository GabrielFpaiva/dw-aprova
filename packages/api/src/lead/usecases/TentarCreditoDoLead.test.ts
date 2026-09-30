import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INTERVALO_ENTRE_TENTATIVAS_MS } from '@credito/regras'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import {
	ADMIN_ID,
	BUREAU_MOCK_REGISTRY,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	relogioControlavel,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { CadastrarLeadPeloHub } from './CadastrarLeadPeloHub'
import { TentarCreditoDoLead } from './TentarCreditoDoLead'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/**
 * O "Tentar de novo" da B02 (task 18): o único disparo manual da análise de crédito do lead, para a
 * consulta que ficou sem resposta no cadastro. Repete o caminho do cadastro (`analisarCredito`), com
 * as mesmas regras da consulta: dentro do intervalo entre tentativas, o bureau não é chamado de novo.
 */
describe('TentarCreditoDoLead', () => {
	let bed: TestBed
	let usecase: TentarCreditoDoLead
	let cadastrar: CadastrarLeadPeloHub
	let leads: LeadRepository
	let bureau: MockConsultaCreditoProvider
	let relogio: ReturnType<typeof relogioControlavel>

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
		relogio = relogioControlavel(bed.container, new Date('2026-09-30T12:00:00Z'))
		usecase = bed.resolve(TentarCreditoDoLead)
		cadastrar = bed.resolve(CadastrarLeadPeloHub)
		leads = bed.resolve(LeadRepository)
		bureau = bed.resolve(ConsultaCreditoProvider)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bureau.consultados.length = 0
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const leadCom = async (cenario: MockConsultaCreditoProvider['cenario']) => {
		bureau.cenario = cenario
		const feito = await cadastrar.execute(
			{ nome: 'Marcos Vieira', cpf: '52998224725', telefone: '83998765432', consentimento: true },
			corretor,
		)
		bureau.consultados.length = 0
		return feito
	}

	it('pendente, passado o intervalo, com o bureau de volta: aprovado libera o lead', async () => {
		const { clienteId, leadId } = await leadCom('FALHA')
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		bureau.cenario = 'LIBERA'

		expect(await usecase.execute({ id: leadId }, corretor)).toEqual({ credito: 'LIBERADO' })
		expect((await leads.findByClienteId(clienteId))?.estado).toBe(EstadoLead.RECUPERADO)
		expect(bureau.consultados).toHaveLength(1)
	})

	it('dentro do intervalo, segue pendente sem pagar o bureau de novo', async () => {
		const { leadId } = await leadCom('FALHA')
		bureau.cenario = 'LIBERA'

		expect(await usecase.execute({ id: leadId }, corretor)).toEqual({ credito: 'PENDENTE' })
		expect(bureau.consultados).toHaveLength(0)
	})

	it('consulta que já respondeu não se repete', async () => {
		const { leadId } = await leadCom('BLOQUEIA')

		expect((await erroDe(usecase.execute({ id: leadId }, corretor))).code).toBe('CONSULTA_NAO_PENDENTE')
		expect(bureau.consultados).toHaveLength(0)
	})

	it('lead de outra carteira responde como se não existisse', async () => {
		const { leadId } = await leadCom('FALHA')

		expect((await erroDe(usecase.execute({ id: leadId }, outroCorretor))).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('o Gerente não tenta: a fila é do corretor', async () => {
		const { leadId } = await leadCom('FALHA')

		expect((await erroDe(usecase.execute({ id: leadId }, gerente))).code).toBe('NAO_AUTORIZADO')
	})
})
