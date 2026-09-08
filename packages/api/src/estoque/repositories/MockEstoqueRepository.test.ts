import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { Empreendimento, Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockEmpreendimentoRepository, MockUnidadeRepository } from './MockEstoqueRepository'

const empreendimento = () =>
	Empreendimento.criar({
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
		caracteristicas: ['portaria'],
		galeria: [],
	})

const unidade = (empreendimentoId: string) =>
	Unidade.criar({
		empreendimentoId,
		bloco: 'A',
		numero: '101',
		andar: 1,
		planta: '2Q',
		quartos: 2,
		metragem: 48,
		valor: '210000.00',
	})

describe('MockEstoqueRepository', () => {
	it('guarda cópia do empreendimento e não observa mutação sem save', async () => {
		const repo = new MockEmpreendimentoRepository()
		const e = empreendimento()
		await repo.save(e)
		e.publicar()
		expect((await repo.findById(e.id.value))?.publicado).toBe(false)
	})

	it('guarda cópia da unidade e não observa mutação sem save', async () => {
		const repo = new MockUnidadeRepository()
		const e = empreendimento()
		const u = unidade(e.id.value)
		await repo.save(u)
		u.bloquear('erro de cadastro')
		expect((await repo.findById(u.id.value))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		const lida = await repo.findById(u.id.value)
		lida?.bloquear('outro erro')
		expect((await repo.findById(u.id.value))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})
})
