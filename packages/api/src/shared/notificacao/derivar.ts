import { randomUUID } from 'node:crypto'
import type { AcaoAuditada } from '@shared/auditoria/acoes'
import type { EventoPendente } from '@shared/auditoria/gravar'
import { notificacao, preferenciaNotificacao, usuario } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, inArray } from 'drizzle-orm'
import { decidirEmail } from './preferencia'
import { type AutorDoEvento, type Aviso, avisoDaGerente, REGRAS_POR_ACAO } from './regras'

/**
 * As notificações de um evento de auditoria, gravadas na transação da ação — ela desfeita, elas
 * somem junto, e nenhum e-mail sai para o que não aconteceu.
 *
 * Quem agiu não é avisado da própria ação (salvo o aviso com `incluiAutor`: o da órfã, que o Gerente autor é quem
 * atribui, E-3b), e só usuário ativo recebe. Devolve os ids que ficaram
 * `PENDENTE`: são os que o `Handler` despacha depois do commit.
 *
 * Uma regra pode devolver mais de um aviso, cada um com o seu alvo; quem aparece em dois recebe só
 * o primeiro — um evento, uma notificação por pessoa (o fallback aos administradores de dois
 * responsáveis inativos não duplica).
 */
export async function derivarNotificacoes(
	evento: EventoPendente,
	eventoId: string,
	autor: AutorDoEvento,
	tx: Transaction,
): Promise<string[]> {
	const regra = REGRAS_POR_ACAO[evento.acao as AcaoAuditada]
	const daGerente = await avisoDaGerente(evento, autor, tx)
	if (!regra && !daGerente) return []

	const resultado = regra ? await regra(evento, autor, tx) : null
	const daRegra: readonly Aviso[] = resultado === null ? [] : 'tipo' in resultado ? [resultado] : resultado
	/**
	 * O da gerente por último (revisão da #441): quem a ação já avisa fica com o aviso próprio, com o tipo, o texto e o
	 * destino dele (a inconformidade, o documento devolvido com o motivo); o da gerente vai só a quem sobra. Um aviso por
	 * pessoa por evento, como sempre.
	 */
	const avisos: readonly Aviso[] = daGerente ? [...daRegra, daGerente] : daRegra

	const vistos = new Set<string>()
	const porAviso = avisos.map(aviso => {
		const candidatos = [...new Set(aviso.destinatarios)].filter(
			id => (aviso.incluiAutor || id !== autor.id) && !vistos.has(id),
		)
		for (const id of candidatos) vistos.add(id)
		return { aviso, candidatos }
	})
	if (vistos.size === 0) return []

	const ativos = new Set(
		(
			await tx
				.select({ id: usuario.id })
				.from(usuario)
				.where(and(inArray(usuario.id, [...vistos]), eq(usuario.ativo, true)))
		).map(ativo => ativo.id),
	)
	if (ativos.size === 0) return []

	const preferencias = await tx
		.select()
		.from(preferenciaNotificacao)
		.where(inArray(preferenciaNotificacao.usuarioId, [...ativos]))
	const porUsuario = new Map(preferencias.map(preferencia => [preferencia.usuarioId, preferencia]))

	const linhas = porAviso.flatMap(({ aviso, candidatos }) =>
		candidatos
			.filter(id => ativos.has(id))
			.map(id => ({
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
			})),
	)
	await tx.insert(notificacao).values(linhas)

	return linhas.filter(linha => linha.email === 'PENDENTE').map(linha => linha.id)
}
