import type { EscopoDeClientes } from '@cliente/objects'
import type { Pagina } from '@shared/objects'
import { Visita } from '@visita/entities'
import { injectable } from 'tsyringe-neo'
import type { FiltroDeVisitas, Remarcacao } from './VisitaRepository'
import { VisitaRepository } from './VisitaRepository'

/**
 * Copia na escrita e na leitura, pelo caminho do `restore` — o mesmo que o Drizzle percorre
 * para virar linha e voltar. Guardar o objeto vivo faria o mock afirmar uma persistência que
 * o banco não daria: mutação sem `save()` apareceria na leitura seguinte.
 */
const copiar = (visita: Visita): Visita =>
	Visita.restore({
		id: visita.id.value,
		interesseId: visita.interesseId.value,
		clienteId: visita.clienteId.value,
		empreendimentoId: visita.empreendimentoId?.value ?? null,
		unidadeId: visita.unidadeId?.value ?? null,
		corretorId: visita.corretorId?.value ?? null,
		estado: visita.estado,
		inicioEm: visita.inicioEm,
		fimEm: visita.fimEm,
		local: visita.local,
		observacao: visita.observacao,
		encerradaEm: visita.encerradaEm,
		motivoEncerramento: visita.motivoEncerramento,
	})

@injectable()
export class MockVisitaRepository extends VisitaRepository {
	private readonly registros = new Map<string, Visita>()
	private readonly historico: Remarcacao[] = []

	async findById(id: string): Promise<Visita | null> {
		const guardada = this.registros.get(id)
		return guardada ? copiar(guardada) : null
	}

	async findVivaDoInteresse(interesseId: string): Promise<Visita | null> {
		const viva = [...this.registros.values()].find(v => v.estaViva && v.interesseId.value === interesseId)
		return viva ? copiar(viva) : null
	}

	async findMany(escopo: EscopoDeClientes, filtro: FiltroDeVisitas, pagina: Pagina): Promise<Visita[]> {
		if (escopo.tipo === 'NENHUM') return []
		/** A visita acontece antes de existir negociação: o correspondente não alcança. */
		if (escopo.tipo === 'ATRIBUIDOS') return []

		const noEscopo = [...this.registros.values()].filter(
			visita => escopo.tipo === 'TODOS' || visita.corretorId?.value === escopo.corretorId,
		)

		return noEscopo
			.filter(visita => !filtro.clienteId || visita.clienteId.value === filtro.clienteId)
			.filter(visita => !filtro.interesseId || visita.interesseId.value === filtro.interesseId)
			.filter(visita => !filtro.de || visita.inicioEm.getTime() >= filtro.de.getTime())
			.filter(visita => !filtro.ate || visita.inicioEm.getTime() <= filtro.ate.getTime())
			.sort((a, b) => a.inicioEm.getTime() - b.inicioEm.getTime() || a.id.value.localeCompare(b.id.value))
			.slice(pagina.offset, pagina.offset + pagina.limite)
			.map(copiar)
	}

	async save(visita: Visita): Promise<void> {
		this.registros.set(visita.id.value, copiar(visita))
	}

	async registrarRemarcacao(remarcacao: Remarcacao): Promise<void> {
		this.historico.push({ ...remarcacao })
	}

	async historicoDaVisita(visitaId: string): Promise<Remarcacao[]> {
		return this.historico.filter(r => r.visitaId === visitaId).map(r => ({ ...r }))
	}
}
