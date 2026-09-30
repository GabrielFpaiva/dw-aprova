import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarEmpreendimento,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { TriagensDoCorrespondente } from './TriagensDoCorrespondente'

const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

/**
 * Task 62: os leads cuja triagem o Gerente delegou ao correspondente, na visão geral dele (C01). Com o que
 * ele precisa para triar: o nome, o CPF (quando há cliente) e o WhatsApp.
 */
describe('hub · triagens do correspondente', () => {
	let bed: TestBed
	const ler = (ctx: object = correspondente) =>
		bed.resolve<TriagensDoCorrespondente>(TriagensDoCorrespondente).execute({}, ctx as typeof correspondente)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('só o correspondente lê', async () => {
		for (const ctx of [gerente, corretor]) {
			const { error } = await tryCatchAsync(() => ler(ctx))
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('traz os delegados a ele, a delegação mais antiga primeiro, com CPF e WhatsApp', async () => {
		const cliente = await criarCliente({ nome: 'Bruno', cpf: '52998224725', telefone: '83988887777' })
		await criarLead({
			clienteId: cliente.id,
			origem: 'INSTAGRAM',
			triagemDelegadaA: CORRESPONDENTE_ID,
			triagemDelegadaEm: diasAtras(1),
		})
		await criarLeadDaCaptura({
			nome: 'Ana da Captura',
			telefone: '83999990000',
			triagemDelegadaA: CORRESPONDENTE_ID,
			triagemDelegadaEm: diasAtras(2),
		})
		// de outro correspondente, e sem delegação: fora
		const outro = await criarCorrespondente()
		await criarLeadDaCaptura({ nome: 'De outro', triagemDelegadaA: outro.id, triagemDelegadaEm: new Date() })
		await criarLeadDaCaptura({ nome: 'Sem delegação' })

		const { leads } = await ler()

		expect(leads.map(l => [l.nome, l.cpf, l.telefone, l.origem])).toEqual([
			['Ana da Captura', null, '83999990000', null],
			['Bruno', '52998224725', '83988887777', 'INSTAGRAM'],
		])
		expect(leads[0]?.delegadaEm).toBeInstanceOf(Date)
	})

	it('o lead que saiu da fila do Gerente (negociação viva, encerrado) sai também da dele', async () => {
		const emp = await criarEmpreendimento()
		const unidade = await criarUnidade(emp.id)
		const negociando = await criarCliente({ nome: 'Negociando', corretorId: CORRETOR_ID })
		await criarNegociacao({ clienteId: negociando.id, unidadeId: unidade.id, corretorId: CORRETOR_ID })
		const delegado = { triagemDelegadaA: CORRESPONDENTE_ID, triagemDelegadaEm: new Date() }
		await criarLead({ clienteId: negociando.id, ...delegado })
		await criarLeadDaCaptura({ nome: 'Encerrado', estado: 'SEM_POSSIBILIDADE', ...delegado })
		await criarLeadDaCaptura({ nome: 'Na fila', ...delegado })

		expect((await ler()).leads.map(l => l.nome)).toEqual(['Na fila'])
	})
})
