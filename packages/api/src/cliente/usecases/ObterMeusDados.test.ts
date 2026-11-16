import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { mascararCpfDoProprio } from '@shared/objects'
import { erroDe } from '@test/support/erro'
import { ObterMeusDados } from './ObterMeusDados'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

async function comCliente() {
	const clientes = new MockClienteRepository()
	await clientes.save(
		Cliente.restore({
			id: CLIENTE,
			cpf: '52998224725',
			nome: 'Maria de Souza',
			email: 'maria@exemplo.com',
			telefone: null,
			corretorId: null,
			renda: { tipo: TipoRenda.INFORMAL, valorMensalCentavos: 240000 },
		}),
	)
	return clientes
}

describe('ObterMeusDados', () => {
	it('os dados do próprio cliente, com o CPF mascarado', async () => {
		const saida = await new ObterMeusDados(await comCliente()).execute({}, { clienteId: CLIENTE })
		expect(saida).toEqual({
			nome: 'Maria de Souza',
			cpfMascarado: '***.982.247-**',
			email: 'maria@exemplo.com',
			telefone: null,
			renda: { tipo: TipoRenda.INFORMAL, valorMensalCentavos: 240000 },
		})
		// o CPF inteiro nunca volta, em campo nenhum
		expect(JSON.stringify(saida)).not.toContain('52998224725')
	})

	it('sem renda declarada: renda nula', async () => {
		const clientes = new MockClienteRepository()
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: null,
			}),
		)
		expect(await new ObterMeusDados(clientes).execute({}, { clienteId: CLIENTE })).toMatchObject({
			nome: null,
			renda: null,
		})
	})

	it('a máscara mostra só os seis dígitos do meio', () => {
		expect(mascararCpfDoProprio('52998224725')).toBe('***.982.247-**')
		expect(mascararCpfDoProprio('529.982.247-25')).toBe('***.982.247-**')
		expect(mascararCpfDoProprio('123')).toBe('***.***.***-**')
	})

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		expect(await erroDe(new ObterMeusDados(await comCliente()).execute({}, {}))).toMatchObject({
			code: 'NAO_AUTENTICADO',
		})
	})

	it('cliente que não existe: CLIENTE_NAO_ENCONTRADO', async () => {
		expect(
			await erroDe(new ObterMeusDados(new MockClienteRepository()).execute({}, { clienteId: CLIENTE })),
		).toMatchObject({ code: 'CLIENTE_NAO_ENCONTRADO' })
	})
})
