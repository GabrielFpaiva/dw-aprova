import { Empreendimento, Unidade } from '@estoque/entities'
import { injectable } from 'tsyringe-neo'
import type { FiltroEmpreendimento, FiltroUnidade, UnidadeHistorico } from './EstoqueRepository'
import { EmpreendimentoRepository, UnidadeRepository } from './EstoqueRepository'

const copiarEmpreendimento = (e: Empreendimento) =>
	Empreendimento.restore({
		id: e.id.value,
		nome: e.nome,
		endereco: e.endereco,
		descricao: e.descricao,
		caracteristicas: e.caracteristicas,
		galeria: e.galeria,
		publicado: e.publicado,
	})
const copiarUnidade = (u: Unidade) =>
	Unidade.restore({
		id: u.id.value,
		empreendimentoId: u.empreendimentoId.value,
		bloco: u.bloco,
		numero: u.numero,
		andar: u.andar,
		planta: u.planta,
		quartos: u.quartos,
		metragem: u.metragem,
		valor: u.valor,
		estado: u.estado,
		motivoBloqueio: u.motivoBloqueio,
	})

@injectable()
export class MockEmpreendimentoRepository extends EmpreendimentoRepository {
	private readonly registros = new Map<string, Empreendimento>()
	async findById(id: string): Promise<Empreendimento | null> {
		const e = this.registros.get(id)
		return e ? copiarEmpreendimento(e) : null
	}
	async list(filtro: FiltroEmpreendimento = {}): Promise<Empreendimento[]> {
		return [...this.registros.values()]
			.filter(e => filtro.publicado === undefined || e.publicado === filtro.publicado)
			.map(copiarEmpreendimento)
	}
	async save(e: Empreendimento): Promise<void> {
		this.registros.set(e.id.value, copiarEmpreendimento(e))
	}
}

@injectable()
export class MockUnidadeRepository extends UnidadeRepository {
	private readonly registros = new Map<string, Unidade>()
	private readonly historico = new Map<string, UnidadeHistorico[]>()
	async findById(id: string): Promise<Unidade | null> {
		const u = this.registros.get(id)
		return u ? copiarUnidade(u) : null
	}
	async list(filtro: FiltroUnidade): Promise<Unidade[]> {
		return [...this.registros.values()]
			.filter(
				u =>
					u.empreendimentoId.value === filtro.empreendimentoId &&
					(filtro.estado === undefined || u.estado === filtro.estado),
			)
			.map(copiarUnidade)
	}
	async save(u: Unidade): Promise<void> {
		this.registros.set(u.id.value, copiarUnidade(u))
	}
	async updateMetadata(u: Unidade): Promise<void> {
		const atual = this.registros.get(u.id.value)
		if (!atual) return
		this.registros.set(
			u.id.value,
			copiarUnidade(
				Unidade.restore({
					id: u.id.value,
					empreendimentoId: u.empreendimentoId.value,
					bloco: u.bloco,
					numero: u.numero,
					andar: u.andar,
					planta: u.planta,
					quartos: u.quartos,
					metragem: u.metragem,
					valor: u.valor,
					estado: atual.estado,
					motivoBloqueio: atual.motivoBloqueio,
				}),
			),
		)
	}
	async saveHistorico(h: UnidadeHistorico): Promise<void> {
		const lista = this.historico.get(h.unidadeId) ?? []
		lista.push({ ...h })
		this.historico.set(h.unidadeId, lista)
	}
	async listHistorico(id: string): Promise<UnidadeHistorico[]> {
		return (this.historico.get(id) ?? []).map(h => ({ ...h }))
	}
}
