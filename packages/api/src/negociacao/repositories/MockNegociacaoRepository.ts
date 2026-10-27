import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import type { EscopoDeNegociacoes } from '@negociacao/objects'
import type { Pagina } from '@shared/objects'
import { injectable } from 'tsyringe-neo'
import { type DonoDeNegociacoes, NegociacaoRepository } from './NegociacaoRepository'

/** Copia na escrita e na leitura, pelo caminho do `restore`. Ver a nota no mock do interesse. */
const copiar = (negociacao: Negociacao): Negociacao =>
	Negociacao.restore({
		id: negociacao.id.value,
		clienteId: negociacao.clienteId.value,
		empreendimentoId: negociacao.empreendimentoId?.value ?? null,
		preferenciaAndar: negociacao.preferenciaAndar,
		unidadeId: negociacao.unidadeId?.value ?? null,
		corretorId: negociacao.corretorId.value,
		interesseId: negociacao.interesseId.value,
		correspondenteId: negociacao.correspondenteId?.value ?? null,
		etapa: negociacao.etapa,
		encerradaEm: negociacao.encerradaEm,
		acessoCorretorAte: negociacao.acessoCorretorAte,
		motivoEncerramento: negociacao.motivoEncerramento,
		venda: negociacao.venda,
	})

/** Mesma pergunta que `alcanca`, de `EscopoDeClientes`, feita para o escopo de negociações. */
function alcancaNegociacao(escopo: EscopoDeNegociacoes, negociacao: Negociacao): boolean {
	switch (escopo.tipo) {
		case 'TODAS':
			return true
		case 'DO_CORRETOR':
			return negociacao.corretorId.value === escopo.corretorId
		case 'DO_CORRESPONDENTE':
			return negociacao.correspondenteId?.value === escopo.correspondenteId
		case 'NENHUMA':
			return false
	}
}

@injectable()
export class MockNegociacaoRepository extends NegociacaoRepository {
	private readonly registros = new Map<string, Negociacao>()

	async findById(id: string): Promise<Negociacao | null> {
		const guardada = this.registros.get(id)
		return guardada ? copiar(guardada) : null
	}

	/** O mock roda numa thread só: não há corrida para travar, e a leitura é a mesma. */
	async findByIdTravada(id: string): Promise<Negociacao | null> {
		return this.findById(id)
	}

	async findAtivaDoCliente(clienteId: string): Promise<Negociacao | null> {
		return this.ativa(n => n.clienteId.value === clienteId)
	}

	/** A mais nova pela ordem de inserção invertida, como o `findMany` daqui. */
	async findUltimaNaoCanceladaDoCliente(clienteId: string): Promise<Negociacao | null> {
		const achada = [...this.registros.values()]
			.reverse()
			.find(n => n.clienteId.value === clienteId && n.etapa !== EtapaNegociacao.CANCELADA)
		return achada ? copiar(achada) : null
	}

	async existeDoCliente(clienteId: string): Promise<boolean> {
		return [...this.registros.values()].some(n => n.clienteId.value === clienteId)
	}

	async findAtivaDaUnidade(unidadeId: string): Promise<Negociacao | null> {
		return this.ativa(n => n.unidadeId?.value === unidadeId)
	}

	/**
	 * A entidade não carrega `createdAt`, então o mais novo primeiro aqui é a ordem de
	 * inserção invertida — o mesmo que `MockClienteRepository` e `MockInteresseRepository`
	 * fazem, e o mais perto do `ORDER BY created_at DESC` do Drizzle sem inventar um relógio.
	 */
	async findMany(escopo: EscopoDeNegociacoes, pagina: Pagina): Promise<Negociacao[]> {
		const todas = [...this.registros.values()].reverse().filter(n => alcancaNegociacao(escopo, n))

		return todas.slice(pagina.offset, pagina.offset + pagina.limite).map(copiar)
	}

	async findIdsDoCorretor(corretorId: string): Promise<string[]> {
		return [...this.registros.values()].filter(n => n.corretorId.value === corretorId).map(n => n.id.value)
	}

	async findIdsDoCorrespondente(correspondenteId: string): Promise<string[]> {
		return [...this.registros.values()]
			.filter(n => n.correspondenteId?.value === correspondenteId)
			.map(n => n.id.value)
	}

	async findClienteIdsComNegociacaoAtiva(dono: DonoDeNegociacoes): Promise<string[]> {
		return [...this.registros.values()]
			.filter(
				n =>
					n.estaAtiva &&
					(dono.tipo === 'DO_CORRETOR'
						? n.corretorId.value === dono.corretorId
						: n.correspondenteId?.value === dono.correspondenteId),
			)
			.map(n => n.clienteId.value)
	}

	async save(negociacao: Negociacao): Promise<void> {
		this.registros.set(negociacao.id.value, copiar(negociacao))
	}

	private ativa(filtro: (negociacao: Negociacao) => boolean): Negociacao | null {
		const achada = [...this.registros.values()].find(n => n.estaAtiva && filtro(n))
		return achada ? copiar(achada) : null
	}
}
