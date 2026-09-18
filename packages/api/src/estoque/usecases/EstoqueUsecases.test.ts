import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { Empreendimento } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockEmpreendimentoRepository, MockUnidadeRepository } from '@estoque/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage/MockDocumentoStorage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	BloquearUnidade,
	CriarEmpreendimento,
	CriarEmpreendimentoInputSchema,
	CriarUnidade,
	CriarUnidadeInputSchema,
	EditarEmpreendimentoInputSchema,
	EditarUnidadeInputSchema,
	LiberarUnidade,
	ListarEmpreendimentos,
	ListarUnidades,
	ObterEmpreendimento,
} from './index'

const admin = {
	usuario: { id: '11111111-1111-4111-8111-111111111111', email: 'admin@dw.com', papel: Papel.ADMIN_IMOVEIS },
}
const cliente = {
	usuario: { id: '22222222-2222-4222-8222-222222222222', email: 'cliente@dw.com', papel: Papel.CLIENTE },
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

describe('regressões da revisão de estoque', () => {
	it('limita nomes em criação e edição', () => {
		for (const schema of [CriarEmpreendimentoInputSchema, EditarEmpreendimentoInputSchema]) {
			expect(
				schema.safeParse({ ...dadosEmpreendimento, id: admin.usuario.id, nome: 'a'.repeat(160) }).success,
			).toBe(true)
			expect(
				schema.safeParse({ ...dadosEmpreendimento, id: admin.usuario.id, nome: 'a'.repeat(161) }).success,
			).toBe(false)
		}
	})
	it('recusa documentos privados e caminhos relativos na galeria', () => {
		for (const path of [
			'negociacao/123/rg.pdf',
			'galeria/../rg.png',
			'galeria/rg.pdf',
			'galeria/sub/rg.png',
		]) {
			expect(
				CriarEmpreendimentoInputSchema.safeParse({ ...dadosEmpreendimento, galeria: [path] }).success,
			).toBe(false)
		}
	})
	it('omite imagens ausentes e nunca assina documentos de registros antigos', async () => {
		const repo = new MockEmpreendimentoRepository()
		const storage = new MockDocumentoStorage()
		const e = Empreendimento.criar({
			...dadosEmpreendimento,
			galeria: ['galeria/ausente.jpg', 'negociacao/123/rg.pdf', 'galeria/ok.png'],
		})
		e.publicar()
		await repo.save(e)
		storage.enviados.set('galeria/ok.png', { bytes: new Uint8Array(), contentType: 'image/png' })
		storage.enviados.set('negociacao/123/rg.pdf', { bytes: new Uint8Array(), contentType: 'application/pdf' })
		const lista = await new ListarEmpreendimentos(storage, repo).execute({}, cliente)
		const detalhe = await new ObterEmpreendimento(storage, repo).execute({ id: e.id.value }, cliente)
		expect(lista.empreendimentos).toHaveLength(1)
		expect(detalhe.empreendimento).toEqual(lista.empreendimentos[0]!)
		expect(detalhe.empreendimento.galeria).toHaveLength(1)
		expect(detalhe.empreendimento.galeria[0]).toContain('/galeria/ok.png')
		expect(detalhe.empreendimento.galeriaChaves).toEqual(['galeria/ausente.jpg', 'galeria/ok.png'])
	})
	it('restaura estado e histórico se a gravação falhar, sem PostgreSQL', async () => {
		const empreendimentos = new MockEmpreendimentoRepository()
		const unidades = new MockUnidadeRepository()
		const e = await new CriarEmpreendimento(empreendimentos).execute(dadosEmpreendimento, admin)
		await new CriarUnidade(empreendimentos, unidades).execute(
			{
				empreendimentoId: e.id,
				bloco: 'A',
				numero: '1',
				andar: 1,
				planta: '2Q',
				quartos: 2,
				metragem: 48,
				valor: '100.00',
			},
			admin,
		)
		const u = (await unidades.list({ empreendimentoId: e.id }))[0]!
		const salvar = unidades.saveHistorico.bind(unidades)
		unidades.saveHistorico = async h => {
			await salvar(h)
			throw new Error('falha audit')
		}
		await expect(
			new BloquearUnidade(unidades).execute({ id: u.id.value, motivo: 'manutenção' }, admin),
		).rejects.toThrow('falha audit')
		expect((await unidades.findById(u.id.value))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect(await unidades.listHistorico(u.id.value)).toHaveLength(0)
		unidades.saveHistorico = salvar
		await new BloquearUnidade(unidades).execute({ id: u.id.value, motivo: 'manutenção' }, admin)
		unidades.saveHistorico = async h => {
			await salvar(h)
			throw new Error('falha audit')
		}
		await expect(new LiberarUnidade(unidades).execute({ id: u.id.value }, admin)).rejects.toThrow(
			'falha audit',
		)
		expect((await unidades.findById(u.id.value))?.estado).toBe(EstadoUnidade.BLOQUEADA)
		expect(await unidades.listHistorico(u.id.value)).toHaveLength(1)
		unidades.saveHistorico = salvar
		await new LiberarUnidade(unidades).execute({ id: u.id.value }, admin)
		expect((await unidades.findById(u.id.value))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect(await unidades.listHistorico(u.id.value)).toHaveLength(2)
	})
})

it('valida limites int4 na criação e edição de unidades', () => {
	const input = {
		id: admin.usuario.id,
		empreendimentoId: admin.usuario.id,
		bloco: 'A',
		numero: '101',
		andar: 1,
		planta: '2Q',
		quartos: 2,
		metragem: 48,
		valor: '210000.00',
	}
	for (const schema of [CriarUnidadeInputSchema, EditarUnidadeInputSchema]) {
		for (const andar of [-2147483648, -1, 0, 2147483647]) {
			expect(schema.safeParse({ ...input, andar }).success).toBe(true)
		}
		for (const andar of [-2147483649, 2147483648, 1.5]) {
			expect(schema.safeParse({ ...input, andar }).success).toBe(false)
		}
		for (const quartos of [0, 2147483647]) {
			expect(schema.safeParse({ ...input, quartos }).success).toBe(true)
		}
		for (const quartos of [-1, 2147483648, 1.5]) {
			expect(schema.safeParse({ ...input, quartos }).success).toBe(false)
		}
	}
})
