import type { Negociacao } from '@negociacao/entities'
import type { EscopoDeNegociacoes } from '@negociacao/objects'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

/** De quem são as negociações: o corretor ou o correspondente delas. */
export type DonoDeNegociacoes = Extract<EscopoDeNegociacoes, { tipo: 'DO_CORRETOR' | 'DO_CORRESPONDENTE' }>

export abstract class NegociacaoRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Negociacao | null>

	/**
	 * A mesma linha do `findById`, travada até o fim da transação.
	 *
	 * `findById` é `SELECT` cru e `save` é upsert incondicional: duas transações leem a mesma
	 * etapa, decidem em cima dela e gravam uma por cima da outra. O cancelamento devolve a
	 * unidade e escreve `CANCELADA`; a abertura do processo, que tinha lido `INICIADA`,
	 * regrava `FINANCIAMENTO_EM_ANDAMENTO` em seguida — e sobra negociação viva com o
	 * apartamento já disponível para outro corretor.
	 *
	 * Quem vai gravar a negociação lê por aqui e revalida depois da trava: a segunda
	 * transação espera a primeira commitar e relê a linha como ela ficou. Quem só lê continua
	 * no `findById`, que não trava nada.
	 */
	abstract findByIdTravada(id: string, tx: Transaction): Promise<Negociacao | null>

	/** A da tela 20 do Hub e a da rota do app — o índice único garante que é uma só. */
	abstract findAtivaDoCliente(clienteId: string, tx?: Transaction): Promise<Negociacao | null>

	/**
	 * A do app (task 31): a mais nova que não foi cancelada, inclusive a do imóvel entregue, que a `findAtivaDoCliente`
	 * deixa de fora. A Minha compra e a lista de documentos leem por aqui; quem grava segue na ativa.
	 */
	abstract findUltimaNaoCanceladaDoCliente(clienteId: string, tx?: Transaction): Promise<Negociacao | null>

	/**
	 * Se o cliente já teve negociação, em qualquer etapa (a cancelada também). Task 119: o app só dá 404 em Meus
	 * documentos a quem teve negociação e todas acabaram canceladas; quem nunca teve vê a consulta da pré-aprovação.
	 */
	abstract existeDoCliente(clienteId: string, tx?: Transaction): Promise<boolean>

	/** Quem está com a unidade agora. `AbrirSolicitacao` usa para recusar troca por unidade ocupada. */
	abstract findAtivaDaUnidade(unidadeId: string, tx?: Transaction): Promise<Negociacao | null>

	abstract findMany(escopo: EscopoDeNegociacoes, pagina: Pagina, tx?: Transaction): Promise<Negociacao[]>

	/**
	 * Todos os ids de negociação do corretor, sem paginação e sem filtro de etapa — aberta ou
	 * encerrada, todas contam. Existe para `ListarDevolvidosDoCorretor`: a fila de correções
	 * do corretor não pode truncar em silêncio um corretor com muitas negociações na história,
	 * então ela pede ids, não entidades — o mesmo raciocínio que já deu a
	 * `DocumentoRepository.findDevolvidosEmAberto` um parâmetro de lista de ids.
	 */
	abstract findIdsDoCorretor(corretorId: string, tx?: Transaction): Promise<string[]>

	abstract findIdsDoCorrespondente(correspondenteId: string, tx?: Transaction): Promise<string[]>

	/**
	 * Os clientes com negociação **ativa** do corretor ou do correspondente, sem paginação — como
	 * `findIdsDoCorretor`, é o filtro de uma fila, não a fila. Existe para o documento do
	 * onboarding (sem negociação) entrar na fila de revisão do correspondente e na de correções do
	 * corretor: sem negociação a comparar, o recorte é pelo cliente. Ativa, e não "qualquer uma",
	 * pelo mesmo motivo de `EscopoDeClientes` (`ATRIBUIDOS`): acabada a venda, quem trabalhou nela
	 * não segue com o cliente. O índice único de negociação ativa por cliente garante que não há
	 * repetição.
	 */
	abstract findClienteIdsComNegociacaoAtiva(dono: DonoDeNegociacoes, tx?: Transaction): Promise<string[]>

	abstract save(negociacao: Negociacao, tx?: Transaction): Promise<void>
}
