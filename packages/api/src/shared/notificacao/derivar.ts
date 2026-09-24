import { randomUUID } from 'node:crypto'
import type { AcaoAuditada } from '@shared/auditoria/acoes'
import type { EventoPendente } from '@shared/auditoria/gravar'
import { notificacao, preferenciaNotificacao, usuario } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, inArray } from 'drizzle-orm'
import { decidirEmail } from './preferencia'
import { type AutorDoEvento, REGRAS_POR_ACAO } from './regras'

/**
 * As notificações de um evento de auditoria, gravadas na transação da ação — ela desfeita, elas
 * somem junto, e nenhum e-mail sai para o que não aconteceu.
 *
 * Quem agiu não é avisado da própria ação, e só usuário ativo recebe. Devolve os ids que ficaram
 * `PENDENTE`: são os que o `Handler` despacha depois do commit.
 */
export async function derivarNotificacoes(
	evento: EventoPendente,
	eventoId: string,
	autor: AutorDoEvento,
	tx: Transaction,
): Promise<string[]> {
	const regra = REGRAS_POR_ACAO[evento.acao as AcaoAuditada]
	if (!regra) return []

	const aviso = await regra(evento, autor, tx)
	if (!aviso) return []

	const candidatos = [...new Set(aviso.destinatarios)].filter(id => id !== autor.id)
	if (candidatos.length === 0) return []

	const ativos = await tx
		.select({ id: usuario.id })
		.from(usuario)
		.where(and(inArray(usuario.id, candidatos), eq(usuario.ativo, true)))
	if (ativos.length === 0) return []

	const preferencias = await tx
		.select()
		.from(preferenciaNotificacao)
		.where(
			inArray(
				preferenciaNotificacao.usuarioId,
				ativos.map(ativo => ativo.id),
			),
		)
	const porUsuario = new Map(preferencias.map(preferencia => [preferencia.usuarioId, preferencia]))

	const linhas = ativos.map(({ id }) => ({
		id: randomUUID(),
		destinatarioId: id,
		tipo: aviso.tipo,
		titulo: aviso.titulo,
		descricao: aviso.descricao,
		entidade: aviso.alvo?.entidade ?? evento.entidade,
		entidadeId: aviso.alvo?.entidadeId ?? evento.entidadeId,
		clienteId: evento.clienteId,
		eventoAuditoriaId: eventoId,
		email: decidirEmail(aviso.tipo, porUsuario.get(id)),
	}))
	await tx.insert(notificacao).values(linhas)

	return linhas.filter(linha => linha.email === 'PENDENTE').map(linha => linha.id)
}
