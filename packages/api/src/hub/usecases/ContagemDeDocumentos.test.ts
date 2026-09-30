import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { ListarDocumentosDoCliente } from '@documento/usecases'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth/Papel'
import { SHARED_REGISTRY } from '@shared/registry'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarDocumento,
	criarEmpreendimento,
	criarNegociacao,
	criarUnidade,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { DetalheDoCliente } from './DetalheDoCliente'
import { NegociacaoDoCorretor } from './NegociacaoDoCorretor'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const em = (dia: number) => new Date(Date.UTC(2026, 8, dia, 13))

/**
 * Task 54: "a contagem de documentos não bate com os recebidos". O número da aba Documentos da B16
 * e da B08 tem de ser o tamanho da lista que a aba mostra (a B09 embutida), para quem está lendo:
 * o Gerente vê tudo, o corretor não vê o documento de uma negociação anterior quando a atual tem vaga
 * do tipo.
 */
describe('hub · a contagem da aba Documentos é a lista da B09', () => {
	let bed: TestBed

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				DOCUMENTO_REGISTRY,
				NEGOCIACAO_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
				SHARED_REGISTRY,
			],
			tables: TABELAS,
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	/** Quantos documentos a B09 mostra a quem lê: as vagas com documento e os de fora delas. */
	async function naLista(clienteId: string, quem: typeof gerente | typeof corretor) {
		const b09 = await bed
			.resolve<ListarDocumentosDoCliente>(ListarDocumentosDoCliente)
			.execute({ id: clienteId }, quem)
		return b09.levas.flatMap(l => l.itens).filter(i => i.documento).length + b09.outros.length
	}

	/**
	 * Renda formal. O app pediu quatro contracheques no onboarding e o correspondente devolveu o
	 * primeiro; o corretor anexou o resto pela negociação, com um comprovante devolvido e reenviado.
	 * Numa negociação anterior, cancelada, o corretor já tinha anexado um RG.
	 */
	async function semear() {
		const ana = await criarCliente({
			nome: 'Ana Paula Santos',
			cpf: '52998224725',
			corretorId: CORRETOR_ID,
			rendaTipo: 'FORMAL',
		})
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const antiga = await criarNegociacao({
			clienteId: ana.id,
			unidadeId: (await criarUnidade(emp.id, { bloco: 'T1', numero: '101' })).id,
			corretorId: CORRETOR_ID,
			etapa: 'CANCELADA',
			encerradaEm: em(5),
			motivoEncerramento: 'cliente desistiu',
		})
		const n = await criarNegociacao({
			clienteId: ana.id,
			unidadeId: (await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })).id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})
		const doc = (
			tipo: string,
			situacao: string,
			dia: number,
			negociacaoId: string | null = n.id,
			extra: Record<string, unknown> = {},
		) =>
			criarDocumento({
				clienteId: ana.id,
				negociacaoId,
				origem: negociacaoId ? 'WHATSAPP' : 'APP',
				anexadoPor: negociacaoId ? CORRETOR_ID : null,
				tipo: tipo as never,
				situacao: situacao as never,
				createdAt: em(dia),
				enviadoEm: em(dia),
				...(situacao === 'APROVADO' || situacao === 'DEVOLVIDO'
					? { revisadoPor: CORRESPONDENTE_ID, revisadoEm: em(dia + 1) }
					: {}),
				...(situacao === 'DEVOLVIDO' ? { motivoDevolucao: 'ilegível' } : {}),
				...extra,
			})

		await doc('RG_CPF', 'APROVADO', 2, antiga.id)
		await doc('CONTRACHEQUE', 'DEVOLVIDO', 6, null)
		await doc('CONTRACHEQUE', 'APROVADO', 6, null)
		await doc('CONTRACHEQUE', 'AGUARDANDO_REVISAO', 6, null)
		await doc('CONTRACHEQUE', 'AGUARDANDO_REVISAO', 6, null)
		await doc('RG_CPF', 'APROVADO', 8)
		await doc('COMPROVANTE_RESIDENCIA', 'DEVOLVIDO', 8)
		await doc('COMPROVANTE_RESIDENCIA', 'AGUARDANDO_REVISAO', 12)
		await doc('FGTS', 'APROVADO', 9)
		await doc('CERTIDAO_NASCIMENTO', 'APROVADO', 9)
		await doc('CERTIDAO_ESTADO_CIVIL', 'AGUARDANDO_REVISAO', 10)
		return { ana, n }
	}

	it('o Gerente, na B16, conta o que a lista dele mostra', async () => {
		const { ana } = await semear()

		const lista = await naLista(ana.id, gerente)
		const b16 = await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: ana.id }, gerente)

		// as sete vagas cheias, o terceiro contracheque do onboarding e o RG da negociação anterior
		expect(lista).toBe(9)
		expect(b16.contagem.documentos).toBe(lista)
	})

	it('o corretor, na B16 e na B08, conta o que a lista dele mostra', async () => {
		const { ana, n } = await semear()

		const lista = await naLista(ana.id, corretor)
		const b16 = await bed.resolve<DetalheDoCliente>(DetalheDoCliente).execute({ id: ana.id }, corretor)
		const b08 = await bed.resolve<NegociacaoDoCorretor>(NegociacaoDoCorretor).execute({ id: n.id }, corretor)

		// o RG da negociação cancelada sai: a vaga de RG é desta negociação
		expect(lista).toBe(8)
		expect(b16.contagem.documentos).toBe(lista)
		expect(b08.contagem.documentos).toBe(lista)
	})
})
