import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import type { Papel } from '@shared/auth/Papel'
import type { Transaction } from './UnitOfWork'

/**
 * O que acompanha a chamada de um usecase, além da entrada dele.
 *
 * `usuario` é quem está executando: o Handler usa para autorizar e o domínio usa para
 * limitar escopo (o corretor só enxerga a própria carteira). `tx` permite encadear
 * usecases dentro da mesma transação.
 *
 * `clienteId` é a outra identidade possível, a do app: não tem papel nem conta, só diz de
 * quem é a jornada. Vem do token curto que `VerificarCodigo` e `RenovarSessao` emitem, e nunca da entrada —
 * `clienteId` no corpo da requisição seria o CPF de qualquer um virando chave da jornada
 * dos outros.
 *
 * `registroDeAuditoria` conta os eventos gravados na execução de um usecase que registra: o
 * `Handler` abre um por `execute` e confere no fim que não ficou em zero.
 *
 * `notificacoesPendentes` junta os ids das notificações cujo e-mail sai depois do commit. Ao
 * contrário do registro de auditoria, é herdada por usecase aninhado: quem a abriu despacha.
 *
 * `sistema` marca a chamada do agendador (`pg_cron`). Só o middleware do token de rotinas o põe, e
 * só usecase que declara `sistema` o aceita — nunca vem da entrada.
 *
 * `contaDesativada` é a marca de quem apresentou uma sessão válida de uma conta do Hub que existe e está
 * desativada (task 106.9): vem sem `usuario`, e o `Handler` responde 403 `CONTA_DESATIVADA` em vez do 401.
 * Só o middleware de autenticação a põe.
 */
export interface ContaDesativada {
	readonly id: string
	readonly papel: Papel
}

export interface ExecutionContext {
	readonly usuario?: AuthenticatedUser
	readonly contaDesativada?: ContaDesativada
	readonly tx?: Transaction
	readonly clienteId?: string
	readonly registroDeAuditoria?: { eventos: number }
	readonly notificacoesPendentes?: string[]
	readonly sistema?: true
}
