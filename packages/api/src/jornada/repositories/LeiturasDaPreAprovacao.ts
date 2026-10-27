import type { TipoRenda } from '@cliente/enums'

/** Uma linha da fila, antes da conta dos documentos, que sai da primeira leva do app (`primeiraLevaDoApp`). */
export interface LinhaDaFila {
	clienteId: string
	nome: string | null
	enviadaEm: Date
	renda: TipoRenda | null
	/**
	 * O cliente do app que entrou sem o link do corretor (revisão do plano, J1): ninguém revisa até o Gerente atribuir
	 * um corretor pelo envio do lead (task 63). Só a fila do Gerente o mostra.
	 * Também é "sem corretor" o cliente cujo `corretor_id` é de uma Gerente (task 118): a conferência é do
	 * CORRETOR, então falta um que confira.
	 */
	semCorretor: boolean
	/** O lead do cliente sem corretor, para o "Atribuir corretor" do Hub; nulo com corretor. */
	leadId: string | null
}

/** As leituras da pré-aprovação no Hub (task 29, frente 4): a fila e a última recusa, que só a auditoria guarda. */
export abstract class LeiturasDaPreAprovacao {
	/** `corretorId` nulo é o Gerente: todos, inclusive os sem corretor. */
	abstract fila(corretorId: string | null): Promise<LinhaDaFila[]>
	/** O papel de `usuarioId` é CORRETOR, o único que confere documento (a carteira da Gerente não confere). */
	abstract ehCorretor(usuarioId: string): Promise<boolean>
	/** O lead do cliente (o mais recente), para a atribuição do Gerente. */
	abstract leadDoCliente(clienteId: string): Promise<string | null>
	abstract ultimaRecusa(clienteId: string): Promise<{ em: Date; motivo: string } | null>
	/** Quando a jornada entrou na análise: a mesma régua do "enviada em" da fila (o `updated_at` da jornada). */
	abstract enviadaEm(clienteId: string): Promise<Date | null>
}
