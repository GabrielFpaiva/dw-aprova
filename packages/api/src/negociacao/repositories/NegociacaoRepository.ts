import type { Negociacao } from '@negociacao/entities'
import type { EscopoDeNegociacoes } from '@negociacao/objects'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class NegociacaoRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Negociacao | null>

	/** A da tela 20 do Hub e a da rota do app — o índice único garante que é uma só. */
	abstract findAtivaDoCliente(clienteId: string, tx?: Transaction): Promise<Negociacao | null>

	/** Quem está com a unidade agora. `AbrirSolicitacao` usa para recusar troca por unidade ocupada. */
	abstract findAtivaDaUnidade(unidadeId: string, tx?: Transaction): Promise<Negociacao | null>

	abstract findMany(escopo: EscopoDeNegociacoes, pagina: Pagina, tx?: Transaction): Promise<Negociacao[]>

	/**
	 * Todos os ids de negociação do corretor, sem paginação e sem filtro de etapa — aberta ou
	 * encerrada, todas contam. Existe para `ListarDevolvidosDoCorretor`: a fila de correções
	 * do corretor não pode truncar em silêncio um corretor com muitas negociações na história,
	 * então ela pede ids, não entidades — o mesmo raciocínio que já deu a
	 * `DocumentoRepository.findDevolvidosDasNegociacoes` um parâmetro de lista de ids.
	 */
	abstract findIdsDoCorretor(corretorId: string, tx?: Transaction): Promise<string[]>

	abstract findIdsDoCorrespondente(correspondenteId: string, tx?: Transaction): Promise<string[]>

	abstract save(negociacao: Negociacao, tx?: Transaction): Promise<void>
}
