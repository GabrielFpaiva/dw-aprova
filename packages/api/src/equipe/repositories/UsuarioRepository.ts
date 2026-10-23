import type { Usuario } from '@equipe/entities'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class UsuarioRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Usuario | null>
	/**
	 * Como `findById`, com a linha travada (`for no key update`) até o fim da transação. É o que serializa
	 * as ações sobre a mesma pessoa: sair, trocar de papel, dar ou receber carteira (review da #79).
	 * Não é `for update` de propósito: este deixa passar o `KEY SHARE` das FKs para `usuario` (aviso, trilha), que
	 * não pode esperar a saída (deadlock com a confirmação do documento, review da 106.5). Continua esperando
	 * `for share`, `for no key update` e `for update`.
	 */
	abstract findByIdTravado(id: string, tx: Transaction): Promise<Usuario | null>
	/**
	 * Como `findByIdTravado`, com `for share`: espera quem está mudando a pessoa (sair, trocar de papel)
	 * e deixa outros leitores passarem. É o que a distribuição do cliente do app usa.
	 */
	abstract findByIdCompartilhado(id: string, tx: Transaction): Promise<Usuario | null>
	abstract findByEmail(email: string, tx?: Transaction): Promise<Usuario | null>
	/** O caminho do link que atribui o lead direto ao corretor. */
	abstract findByCodigoCorretor(codigo: string, tx?: Transaction): Promise<Usuario | null>
	/**
	 * A tela A11. Paginada como as outras listagens do Hub.
	 *
	 * Só papéis internos: `CLIENTE` é papel de sessão do app e não opera o Hub, e uma linha
	 * com ele — vinda de escrita por fora, já que `papel` é `varchar` — faria o schema de
	 * saída recusar a resposta inteira. A tela toda quebraria por causa de uma linha.
	 */
	abstract findMany(pagina: Pagina, tx?: Transaction): Promise<Usuario[]>
	/** Quem pode receber cliente do app agora: corretor ativo (fase 2C). */
	abstract findCorretoresAtivos(tx?: Transaction): Promise<Usuario[]>
	/** Quem pode receber processo agora: correspondente, ativo e disponível. */
	abstract findCorrespondentesDisponiveis(tx?: Transaction): Promise<Usuario[]>
	/**
	 * Os ids dos Gerentes ativos, com as linhas travadas até o fim da
	 * transação.
	 *
	 * A trava é `for no key update`, não `for update`: duas contagens seguem serializadas, mas o `KEY SHARE` das FKs
	 * (aviso aos Gerentes) não espera, e quem já segurou o alvo com `findByIdTravado` não sobe de modo na mesma linha.
	 *
	 * Exige `tx` porque um lock fora de transação não dura nada. A contagem existe para
	 * impedir que o último Gerente seja desativado ou rebaixado, e contagem lida sem
	 * lock mente: dois Gerentes saindo ao mesmo tempo leem "somos dois" e os dois
	 * passam, deixando o sistema sem ninguém que administre gente.
	 */
	abstract travarGerentesAtivos(tx: Transaction): Promise<string[]>
	/** Os mesmos Gerentes, sem lock: para dizer na tela a quem um aviso vai (task 48). */
	abstract gerentesAtivos(tx?: Transaction): Promise<string[]>
	/**
	 * O nome de cada id pedido, numa leitura só: a tela escreve "aprovado por Rodrigo Caldas", não o
	 * id de quem decidiu. Quem não existe fica fora do mapa, e o chamador decide o que escrever.
	 */
	abstract nomesPorId(ids: readonly string[], tx?: Transaction): Promise<Map<string, string>>
	/** Insere. A unicidade de e-mail e de código é do banco, e o usecase traduz a violação. */
	abstract insert(usuario: Usuario, tx?: Transaction): Promise<void>
	abstract save(usuario: Usuario, tx?: Transaction): Promise<void>
}
