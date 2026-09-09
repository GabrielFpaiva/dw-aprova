import type { Usuario } from '@equipe/entities'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class UsuarioRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Usuario | null>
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
	/** Quem pode receber processo agora: correspondente, ativo e disponível. */
	abstract findCorrespondentesDisponiveis(tx?: Transaction): Promise<Usuario[]>
	/**
	 * Os ids dos administradores gerais ativos, com as linhas travadas até o fim da
	 * transação.
	 *
	 * Exige `tx` porque um lock fora de transação não dura nada. A contagem existe para
	 * impedir que o último administrador seja desativado ou rebaixado, e contagem lida sem
	 * lock mente: dois administradores saindo ao mesmo tempo leem "somos dois" e os dois
	 * passam, deixando o sistema sem ninguém que administre gente.
	 */
	abstract travarAdminsGeraisAtivos(tx: Transaction): Promise<string[]>
	/** Insere. A unicidade de e-mail e de código é do banco, e o usecase traduz a violação. */
	abstract insert(usuario: Usuario, tx?: Transaction): Promise<void>
	abstract save(usuario: Usuario, tx?: Transaction): Promise<void>
}
