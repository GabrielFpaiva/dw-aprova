import type { EscopoDeClientes } from '@cliente/objects'
import type { Lead } from '@lead/entities'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

/** O que diz se o lead pode sair pela guarda de 12 meses (D-35), lido com as travas tomadas. */
export interface LeadParaApagar {
	comCliente: boolean
	/** `ultimoContatoDoLead`: o mais recente entre o nascimento, a ação de alguém, a mensagem e o pedido da pessoa. */
	ultimoContato: Date
	/** Um envio ao corretor esperando aceite em `agora`. */
	envioVivo: boolean
	/** Pedidos do titular ainda sem resposta: o pedido só fica sem titular depois de encerrado. */
	pedidosAbertos: number
}

/** O que saiu com o lead sem cliente (D-35). Os pedidos não saem: ficam sem titular. */
export interface ApagadoComOLead {
	conversas: number
	envios: number
	notificacoes: number
	pedidos: number
}

export abstract class LeadRepository {
	/**
	 * A busca por id pede o escopo, como `findMany` já pedia. O lead não tem carteira própria
	 * — a carteira é a do cliente dele, e a do lead da captura é a do responsável (task 63) —, e quem carrega um lead para mudar de estado precisa
	 * da mesma pergunta que a listagem faz. Fora do escopo devolve `null`: para o usecase é
	 * indistinguível de não existir, que é o que impede o erro de contar a um corretor que
	 * aquele lead é de outro.
	 *
	 * É também a leitura de quem vai gravar: a implementação Drizzle trava a linha
	 * (`FOR UPDATE`), então transições concorrentes sobre o mesmo lead se enfileiram em vez
	 * de uma apagar a outra. Quem só quer ler usa `findByIdNoEscopo`.
	 */
	abstract findById(id: string, escopo: EscopoDeClientes, tx?: Transaction): Promise<Lead | null>
	/** Sem escopo, para quem já provou o alcance por outro caminho — e para os testes. */
	abstract findByIdNoEscopo(id: string, tx?: Transaction): Promise<Lead | null>
	abstract findByClienteId(clienteId: string, tx?: Transaction): Promise<Lead | null>
	/**
	 * O lead do cliente, travado (`FOR UPDATE`) até o commit: para quem muda o lead a partir do
	 * cliente, como o crédito aprovado que o libera. Sem a trava, um "Encerrar" ao mesmo tempo se
	 * perdia (review da #158). O mock não tem trava.
	 */
	findByClienteIdForUpdate(clienteId: string, tx: Transaction): Promise<Lead | null> {
		return this.findByClienteId(clienteId, tx)
	}
	/** Paginada e ordenada pelo mesmo motivo de `ClienteRepository.findMany`. */
	abstract findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Lead[]>
	abstract save(lead: Lead, tx?: Transaction): Promise<void>
	/**
	 * Grava só o responsável do lead da captura (task 63): o aceite do envio não é uma mudança do lead, e o
	 * "esperando desde" (`updated_at`) e o estado ficam como estavam — a pessoa espera há o mesmo tempo.
	 */
	abstract gravarResponsavel(lead: Lead, tx?: Transaction): Promise<void>
	/**
	 * Grava só a triagem e a delegação (task 62), sem tocar em `updated_at`: é dele que a A02 e a B02
	 * leem há quanto tempo o lead espera contato, e triar não é contato. O lead já existe.
	 */
	abstract salvarTriagem(lead: Lead, tx?: Transaction): Promise<void>
	/**
	 * O lead da captura ganhou cliente (task 75): grava o `cliente_id` e zera o `responsavel_id` na mesma
	 * escrita (o CHECK `lead_responsavel_so_na_captura` não aceita os dois), e o corretor de origem que o
	 * vínculo deixou (`Lead.vincularAoCliente`). Não toca em `updated_at`: o vínculo não é contato, e a espera
	 * da fila segue contando.
	 */
	abstract vincular(lead: Lead, tx?: Transaction): Promise<void>
	/**
	 * A fusão do lead da captura no lead do cliente (task 75, `Lead.fundir`): regrava o que ficou — inclusive a
	 * origem, que só a fusão reescreve — e apaga o da captura. Quem chama já passou os envios e os pedidos do
	 * titular do lead apagado (as FKs). `esperaDoDescartado`: o estado veio da captura, e a espera (`updated_at`)
	 * vem junto; senão, a do lead que ficou não muda.
	 */
	abstract fundir(
		mantido: Lead,
		descartadoId: string,
		opcoes: { esperaDoDescartado: boolean },
		tx?: Transaction,
	): Promise<void>
	/** Quando o lead nasceu: a fusão (task 75) guarda a origem do mais antigo. */
	abstract criadoEm(id: string, tx?: Transaction): Promise<Date | null>
	/**
	 * Grava o nome e o WhatsApp do lead da captura corrigidos a pedido do titular (task 75). O mesmo WhatsApp
	 * de outro lead da captura (o índice `lead_captura_telefone_unq`) é `TELEFONE_DE_OUTRO_LEAD`.
	 */
	abstract gravarContato(lead: Lead, tx?: Transaction): Promise<void>
	/**
	 * Algum lead, vinculado ou da captura, além de `excetoId`, tem este telefone (só dígitos)? O "Editar contato"
	 * do Hub (task 29) recusa o telefone que já é de outro lead.
	 */
	abstract existeOutroComTelefone(
		telefone: string,
		excetoId: string | null,
		tx?: Transaction,
	): Promise<boolean>
	/**
	 * Insere e devolve o lead que ficou na tabela: o recebido, ou o que outra chamada
	 * simultânea abriu antes para o mesmo cliente. Um lead por cliente é regra do banco —
	 * `cliente_id` é unique —, e `AbrirLead` compara os ids para saber qual dos dois foi.
	 */
	abstract insertOrFind(lead: Lead, tx?: Transaction): Promise<Lead>
	/**
	 * Grava o lead da captura (sem cliente) e devolve o que ficou na tabela: o recebido, ou o que já
	 * estava na fila com o mesmo telefone e ainda sem cliente (task 60). A origem do primeiro vale: é
	 * gravada uma vez só.
	 */
	abstract capturar(lead: Lead, tx?: Transaction): Promise<Lead>

	/** Preenche a observação só se ela estiver vazia: o que o Gerente ou a captura já anotou fica (a Duda, entrega 5). */
	abstract completarObservacao(id: string, observacao: string, tx?: Transaction): Promise<void>

	/** Troca a observação: o lead que volta à fila pela Duda leva o resumo dela (D-29). */
	abstract trocarObservacao(id: string, observacao: string, tx?: Transaction): Promise<void>

	/**
	 * Trava o que a exclusão do lead toca, na ordem do vínculo ao cliente (`VincularLeadAoCliente`: os pedidos, o lead, as
	 * conversas), e lê, depois das travas, o que diz se ele pode sair. Nulo se o lead não existe mais.
	 */
	abstract travarParaApagar(id: string, agora: Date, tx: Transaction): Promise<LeadParaApagar | null>

	/**
	 * Apaga o lead sem cliente (D-35) com as conversas da Duda ligadas a ele, os envios ao corretor e as notificações do lead.
	 * Os pedidos do titular, que devem estar encerrados, ficam sem titular, com `titular_apagado_em = agora`. Quem chama já
	 * passou pelo `travarParaApagar` na mesma transação.
	 */
	abstract apagarSemCliente(id: string, agora: Date, tx: Transaction): Promise<ApagadoComOLead>
}
