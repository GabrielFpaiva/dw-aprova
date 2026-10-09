import type { EscopoDeClientes } from '@cliente/objects'
import { Interesse } from '@interesse/entities'
import type { Pagina } from '@shared/objects'
import { injectable } from 'tsyringe-neo'
import { InteresseRepository } from './InteresseRepository'

/**
 * Copia na escrita e na leitura, pelo caminho do `restore` — o mesmo que o Drizzle percorre
 * para virar linha e voltar. Guardar o objeto vivo faria o mock afirmar uma persistência que
 * o banco não daria: mutação sem `save()` apareceria na leitura seguinte, e o teste passaria
 * por acidente. É a correção que a `Jornada` já levou.
 */
const copiar = (interesse: Interesse): Interesse =>
	Interesse.restore({
		id: interesse.id.value,
		clienteId: interesse.clienteId.value,
		empreendimentoId: interesse.empreendimentoId?.value ?? null,
		preferenciaAndar: interesse.preferenciaAndar,
		unidadeId: interesse.unidadeId?.value ?? null,
		corretorId: interesse.corretorId?.value ?? null,
		estado: interesse.estado,
		observacao: interesse.observacao,
		encerradoEm: interesse.encerradoEm,
	})

@injectable()
export class MockInteresseRepository extends InteresseRepository {
	private readonly registros = new Map<string, Interesse>()

	async findById(id: string): Promise<Interesse | null> {
		const guardado = this.registros.get(id)
		return guardado ? copiar(guardado) : null
	}

	/** Sem concorrência no Mock: a trava é a do Postgres, testada nos `*.corrida.test.ts`. */
	async findByIdTravado(id: string): Promise<Interesse | null> {
		return this.findById(id)
	}

	async findVivosDoCliente(clienteId: string): Promise<Interesse[]> {
		return this.vivos(i => i.clienteId.value === clienteId)
	}

	async findVivosDaUnidade(unidadeId: string): Promise<Interesse[]> {
		return this.vivos(i => i.unidadeId?.value === unidadeId)
	}

	/**
	 * A entidade não carrega `createdAt`, então o mais novo primeiro aqui é a ordem de
	 * inserção invertida — que é o que o `Map` preserva e o mais perto do `ORDER BY
	 * created_at DESC` do Drizzle sem inventar um relógio.
	 */
	async findMany(escopo: EscopoDeClientes, pagina: Pagina): Promise<Interesse[]> {
		if (escopo.tipo === 'NENHUM') return []
		/** O correspondente entra depois que a venda começa: fila de interesse não é dele. */
		if (escopo.tipo === 'ATRIBUIDOS') return []

		const todos = [...this.registros.values()].reverse()
		const noEscopo =
			escopo.tipo === 'TODOS'
				? todos
				: todos.filter(interesse => interesse.corretorId?.value === escopo.corretorId)

		return noEscopo.slice(pagina.offset, pagina.offset + pagina.limite).map(copiar)
	}

	async save(interesse: Interesse): Promise<void> {
		this.registros.set(interesse.id.value, copiar(interesse))
	}

	private vivos(filtro: (interesse: Interesse) => boolean): Interesse[] {
		return [...this.registros.values()].filter(i => i.estaVivo && filtro(i)).map(copiar)
	}
}
