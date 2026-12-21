import { randomUUID } from 'node:crypto'
import { eventoAuditoria, usuario } from '@shared/db/drizzle/schema'
import { derivarNotificacoes } from '@shared/notificacao/derivar'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { DADOS_POR_ACAO, ehAcaoAuditada } from './acoes'
import { ehTransacaoEmMemoria, eventosEmMemoria } from './memoria'

/** O que o usecase declara em `auditar`; o autor é o `Handler` quem resolve, do `ctx`. */
export interface EventoPendente {
	acao: string
	entidade: string
	entidadeId: string
	clienteId: string | null
	dados: Record<string, unknown>
	/**
	 * Só para usecase público cujo autor nasce na própria ação — o aceite de convite. Vem do
	 * código, nunca da entrada, e só vale sem sessão nem token.
	 */
	autorUsuarioId?: string
	/**
	 * O evento aponta o cliente, mas quem chamou ainda não provou ser ele: o pedido de código do app (task 29),
	 * que qualquer um com o CPF faz. O autor é o sistema, nunca o cliente do evento (review do Codex na #269).
	 */
	semPosse?: true
}

interface Autor {
	tipo: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
	id: string | null
	nome: string | null
	papel: string | null
}

/**
 * Quem agiu, **do contexto e nunca da entrada**.
 *
 * - sessão do Hub → o usuário, com o nome lido de `usuario` agora: o token não o traz, e a
 *   cópia no evento é o que sobrevive à saída da pessoa;
 * - token do app → o cliente;
 * - usecase público cujo autor nasce na própria ação (aceitar convite) → o usuário criado,
 *   com nome e papel lidos agora — a linha já está visível na mesma transação;
 * - usecase público sem identidade ainda (o começo do onboarding) → o cliente que o próprio
 *   evento aponta;
 * - nenhum dos três → o sistema, que é o caso das rotinas periódicas.
 *
 * O contexto de sistema vem primeiro: a rotina audita com `clienteId` no evento, e o caminho do
 * usecase público o leria como autor `CLIENTE`.
 */
async function autorDe(
	ctx: ExecutionContext,
	publico: boolean,
	evento: EventoPendente,
	tx: Transaction,
): Promise<Autor> {
	if (ctx.sistema) return { tipo: 'SISTEMA', id: null, nome: null, papel: null }
	if (ctx.usuario) {
		const [linha] = await tx
			.select({ nome: usuario.nome })
			.from(usuario)
			.where(eq(usuario.id, ctx.usuario.id))
		return { tipo: 'USUARIO', id: ctx.usuario.id, nome: linha?.nome ?? null, papel: ctx.usuario.papel }
	}
	if (ctx.clienteId) return { tipo: 'CLIENTE', id: ctx.clienteId, nome: null, papel: null }
	if (publico && evento.autorUsuarioId) {
		const [linha] = await tx
			.select({ nome: usuario.nome, papel: usuario.papel })
			.from(usuario)
			.where(eq(usuario.id, evento.autorUsuarioId))
		return {
			tipo: 'USUARIO',
			id: evento.autorUsuarioId,
			nome: linha?.nome ?? null,
			papel: linha?.papel ?? null,
		}
	}
	if (publico && evento.semPosse) return { tipo: 'SISTEMA', id: null, nome: null, papel: null }
	if (publico && evento.clienteId) return { tipo: 'CLIENTE', id: evento.clienteId, nome: null, papel: null }
	return { tipo: 'SISTEMA', id: null, nome: null, papel: null }
}

/**
 * Grava os eventos de uma execução, na transação da própria ação.
 *
 * Confere o formato de `dados` contra `DADOS_POR_ACAO` antes de gravar: o tipo do `auditar`
 * já cobra isso, mas um cast o contorna, e a auditoria não pode depender de ninguém ter
 * respeitado o tipo. Formato errado lança, e a ação desfaz junto.
 *
 * Cada evento também decide, na mesma transação, se avisa alguém (`derivarNotificacoes`).
 * Devolve os ids das notificações cujo e-mail ficou `PENDENTE`, para o `Handler` despachar
 * depois do commit.
 */
export async function gravarEventos(
	eventos: readonly EventoPendente[],
	ctx: ExecutionContext,
	publico: boolean,
	tx: Transaction,
): Promise<string[]> {
	const notificacoesPendentes: string[] = []
	for (const evento of eventos) {
		if (!ehAcaoAuditada(evento.acao)) {
			throw new BaseError('AUDITORIA_ACAO_DESCONHECIDA', { acao: evento.acao })
		}
		const dados = DADOS_POR_ACAO[evento.acao].strict().parse(evento.dados)
		if (ehTransacaoEmMemoria(tx)) {
			// Repositório Mock sem Postgres (ver `memoria.ts`): mesmo formato conferido, sem banco
			// — e por isso sem o nome do autor, que só a tabela `usuario` tem, e sem notificação, cujos
			// destinatários também só o banco sabe.
			const tipo = ctx.usuario ? 'USUARIO' : ctx.clienteId ? 'CLIENTE' : 'SISTEMA'
			eventosEmMemoria.push({
				acao: evento.acao,
				autorTipo: tipo,
				autorId: ctx.usuario?.id ?? ctx.clienteId ?? null,
				entidade: evento.entidade,
				entidadeId: evento.entidadeId,
				clienteId: evento.clienteId,
				dados,
			})
			continue
		}
		const autor = await autorDe(ctx, publico, evento, tx)
		const eventoId = randomUUID()
		await tx.insert(eventoAuditoria).values({
			id: eventoId,
			acao: evento.acao,
			autorTipo: autor.tipo,
			autorId: autor.id,
			autorNome: autor.nome,
			autorPapel: autor.papel,
			entidade: evento.entidade,
			entidadeId: evento.entidadeId,
			clienteId: evento.clienteId,
			dados,
		})
		notificacoesPendentes.push(
			...(await derivarNotificacoes(
				evento,
				eventoId,
				{
					tipo: autor.tipo,
					id: autor.id,
					nome: autor.nome,
					papel: autor.papel,
					...(ctx.usuario?.papelReal ? { noModoCorretor: true as const } : {}),
				},
				tx,
			)),
		)
	}
	return notificacoesPendentes
}
