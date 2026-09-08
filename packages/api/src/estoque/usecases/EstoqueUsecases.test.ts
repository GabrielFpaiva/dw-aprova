import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { MockEmpreendimentoRepository, MockUnidadeRepository } from '@estoque/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CriarEmpreendimento, CriarUnidade, ListarUnidades } from './index'

const admin = {
	usuario: { id: '11111111-1111-4111-8111-111111111111', email: 'admin@dw.com', papel: Papel.ADMIN_IMOVEIS },
	tx: {} as never,
}
const cliente = {
	usuario: { id: '22222222-2222-4222-8222-222222222222', email: 'cliente@dw.com', papel: Papel.CLIENTE },
	tx: {} as never,
}
const dadosEmpreendimento = {
	nome: 'Parque das Flores',
	endereco: {
		logradouro: 'Rua das Flores',
		numero: '10',
		bairro: 'Centro',
		cidade: 'João Pessoa',
		uf: 'PB',
		cep: '58000-000',
	},
	descricao: 'Apartamentos',
	caracteristicas: [],
	galeria: [],
}

describe('estoque · usecases', () => {
	it('CORRETOR não cria empreendimento', async () => {
		const { error } = await tryCatchAsync(() =>
			new CriarEmpreendimento(new MockEmpreendimentoRepository()).execute(dadosEmpreendimento, {
				usuario: { ...admin.usuario, papel: Papel.CORRETOR },
			}),
		)
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('CLIENTE só vê unidades disponíveis de empreendimento publicado', async () => {
		const empreendimentos = new MockEmpreendimentoRepository()
		const unidades = new MockUnidadeRepository()
		const criado = await new CriarEmpreendimento(empreendimentos).execute(dadosEmpreendimento, admin)
		const e = await empreendimentos.findById(criado.id)
		if (!e) throw new Error('empreendimento não criado')
		e.publicar()
		await empreendimentos.save(e)
		await new CriarUnidade(empreendimentos, unidades).execute(
			{
				empreendimentoId: e.id.value,
				bloco: 'A',
				numero: '101',
				andar: 1,
				planta: '2Q',
				quartos: 2,
				metragem: 48,
				valor: '210000.00',
			},
			admin,
		)
		const unidadeCriada = (await unidades.list({ empreendimentoId: e.id.value }))[0]
		if (!unidadeCriada) throw new Error('unidade não criada')
		unidadeCriada.entrarEmNegociacao()
		await unidades.save(unidadeCriada)
		await new CriarUnidade(empreendimentos, unidades).execute(
			{
				empreendimentoId: e.id.value,
				bloco: 'A',
				numero: '102',
				andar: 1,
				planta: '2Q',
				quartos: 2,
				metragem: 48,
				valor: '210000.00',
			},
			admin,
		)
		const lida = await new ListarUnidades(empreendimentos, unidades).execute(
			{ empreendimentoId: e.id.value },
			cliente,
		)
		expect(lida.unidades).toHaveLength(1)
		expect(lida.unidades[0]?.numero).toBe('102')
	})

	it('rejeita unidade duplicada', async () => {
		const empreendimentos = new MockEmpreendimentoRepository()
		const unidades = new MockUnidadeRepository()
		const criado = await new CriarEmpreendimento(empreendimentos).execute(dadosEmpreendimento, admin)
		const input = {
			empreendimentoId: criado.id,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '210000.00',
		}
		await new CriarUnidade(empreendimentos, unidades).execute(input, admin)
		const { error } = await tryCatchAsync(() =>
			new CriarUnidade(empreendimentos, unidades).execute(input, admin),
		)
		expect((error as BaseError).code).toBe('UNIDADE_DUPLICADA')
	})
})
