import { Empreendimento, Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { transacaoEmMemoria } from '@shared/auditoria/memoria'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import type {
	Faixa,
	FaixasDasDisponiveis,
	FiltroEmpreendimento,
	FiltroUnidade,
	UnidadeHistorico,
} from './EstoqueRepository'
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
		valor: e.valor,
		...e.informacoes,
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
	async withTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
		return fn(transacaoEmMemoria())
	}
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
	async updateMetadata(e: Empreendimento): Promise<void> {
		const atual = this.registros.get(e.id.value)
		if (!atual) return
		this.registros.set(
			e.id.value,
			Empreendimento.restore({
				id: e.id.value,
				nome: e.nome,
				endereco: e.endereco,
				descricao: e.descricao,
				caracteristicas: e.caracteristicas,
				galeria: e.galeria,
				publicado: atual.publicado,
				valor: e.valor,
				...e.informacoes,
			}),
		)
	}
	async updatePublicacao(id: string, publicado: boolean): Promise<void> {
		const atual = this.registros.get(id)
		if (!atual) return
		this.registros.set(
			id,
			Empreendimento.restore({
				id: atual.id.value,
				nome: atual.nome,
				endereco: atual.endereco,
				descricao: atual.descricao,
				caracteristicas: atual.caracteristicas,
				galeria: atual.galeria,
				publicado,
				valor: atual.valor,
				...atual.informacoes,
			}),
		)
	}
}

@injectable()
export class MockUnidadeRepository extends UnidadeRepository {
	private readonly registros = new Map<string, Unidade>()
	private readonly historico = new Map<string, UnidadeHistorico[]>()
	private transacaoPendente: Promise<void> = Promise.resolve()
	/** Sem empreendimentos aqui: todos contam como publicados, menos os que o teste ocultar. */
	private readonly ocultos = new Set<string>()
	ocultarEmpreendimento(empreendimentoId: string): void {
		this.ocultos.add(empreendimentoId)
	}
	async findById(id: string): Promise<Unidade | null> {
		const u = this.registros.get(id)
		return u ? copiarUnidade(u) : null
	}
	/** Em memória não há o que travar: a transação do mock já serializa (`transacaoPendente`). */
	async findByIdTravada(id: string): Promise<Unidade | null> {
		return this.findById(id)
	}
	async findAVenda(id: string): Promise<Unidade | null> {
		const u = this.registros.get(id)
		return u && !this.ocultos.has(u.empreendimentoId.value) ? copiarUnidade(u) : null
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
	async faixasDasDisponiveis(
		empreendimentoIds: readonly string[],
	): Promise<Map<string, FaixasDasDisponiveis>> {
		const faixas = new Map<string, FaixasDasDisponiveis>()
		const ampliar = (f: Faixa | undefined, v: number): Faixa =>
			f ? { de: Math.min(f.de, v), ate: Math.max(f.ate, v) } : { de: v, ate: v }
		for (const u of this.registros.values()) {
			const id = u.empreendimentoId.value
			if (u.estado !== EstadoUnidade.DISPONIVEL || !empreendimentoIds.includes(id)) continue
			const atual = faixas.get(id)
			faixas.set(id, {
				quartos: ampliar(atual?.quartos, u.quartos),
				metragem: ampliar(atual?.metragem, u.metragem),
			})
		}
		return faixas
	}
	async existsByLocation(
		empreendimentoId: string,
		bloco: string,
		numero: string,
		excludeId?: string,
	): Promise<boolean> {
		return [...this.registros.values()].some(
			u =>
				u.empreendimentoId.value === empreendimentoId &&
				u.bloco === bloco &&
				u.numero === numero &&
				u.id.value !== excludeId,
		)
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
	async updateState(
		id: string,
		de: EstadoUnidade,
		para: EstadoUnidade,
		motivoBloqueio: string | null,
	): Promise<boolean> {
		const atual = this.registros.get(id)
		if (!atual || atual.estado !== de) return false
		this.registros.set(
			id,
			copiarUnidade(
				Unidade.restore({
					id: atual.id.value,
					empreendimentoId: atual.empreendimentoId.value,
					bloco: atual.bloco,
					numero: atual.numero,
					andar: atual.andar,
					planta: atual.planta,
					quartos: atual.quartos,
					metragem: atual.metragem,
					valor: atual.valor,
					estado: para,
					motivoBloqueio,
				}),
			),
		)
		return true
	}
	async withTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
		const anterior = this.transacaoPendente
		let liberar!: () => void
		this.transacaoPendente = new Promise<void>(resolve => {
			liberar = resolve
		})
		await anterior
		const registros = new Map([...this.registros].map(([id, u]) => [id, copiarUnidade(u)]))
		const historico = structuredClone(this.historico)
		try {
			// Transação em memória, e não `{}`: a auditoria reconhece a marca e não vai ao banco.
			return await fn(transacaoEmMemoria())
		} catch (error) {
			this.registros.clear()
			for (const [id, u] of registros) this.registros.set(id, u)
			this.historico.clear()
			for (const [id, linhas] of historico) this.historico.set(id, linhas)
			throw error
		} finally {
			liberar()
		}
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
