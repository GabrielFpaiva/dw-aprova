import 'reflect-metadata'
import { expect, it } from 'bun:test'
import { Empreendimento } from '@estoque/entities'
import { db } from '@shared/db/drizzle'
import { erroDe } from '@test/support/erro'
import { DrizzleEmpreendimentoRepository } from './DrizzleEstoqueRepository'

class Desfazer extends Error {}

const dados = {
	nome: 'Parque das Flores',
	endereco: { logradouro: '', numero: '', bairro: 'Centro', cidade: '', uf: '', cep: '' },
	descricao: '',
	caracteristicas: [],
	galeria: [],
}
const informacoes = {
	parcelaAPartirDe: '99999999.99',
	quartos: 'q'.repeat(40),
	metragem: '45 a 52 m²',
	entrega: 'e'.repeat(60),
}

/** Spec da Duda, D-17: os limites do schema são os das colunas, e cada caminho de escrita grava os quatro. */
it('as informações do atendimento vão ao Postgres e voltam, na criação e na edição', async () => {
	const repo = new DrizzleEmpreendimentoRepository()
	const transacao = db.transaction(async tx => {
		const criado = Empreendimento.criar({ ...dados, ...informacoes })
		await repo.save(criado, tx)
		expect((await repo.findById(criado.id.value, tx))?.informacoes).toEqual(informacoes)

		const base = { ...dados, id: criado.id.value, publicado: false }
		await repo.updateMetadata(Empreendimento.restore({ ...base, parcelaAPartirDe: '850' }), tx)
		const vazias = { parcelaAPartirDe: '850.00', quartos: null, metragem: null, entrega: null }
		expect((await repo.findById(criado.id.value, tx))?.informacoes).toEqual(vazias)

		await repo.save(Empreendimento.restore({ ...base, ...informacoes }), tx)
		expect((await repo.findById(criado.id.value, tx))?.informacoes).toEqual(informacoes)
		throw new Desfazer()
	})
	expect(await erroDe(transacao)).toBeInstanceOf(Desfazer)
})
