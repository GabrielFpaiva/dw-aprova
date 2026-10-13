import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { gravarEventos } from '@shared/auditoria/gravar'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { notificacao, usuario } from '@shared/db/drizzle/schema'
import { caminhoNoHub } from '@shared/notificacao/email'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCorrespondente,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	truncar,
} from '@test/support'
import { asc, eq } from 'drizzle-orm'

const gerente: ExecutionContext = {
	usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.GERENTE },
}

function gravar(acao: string, entidadeId: string, dados: Record<string, unknown>): Promise<string[]> {
	return db.transaction(tx =>
		gravarEventos([{ acao, entidade: 'usuario', entidadeId, clienteId: null, dados }], gerente, false, tx),
	)
}

function notificacoes() {
	return db.select().from(notificacao).orderBy(asc(notificacao.destinatarioId))
}

/**
 * Task 98: quem recebe a carteira ou os processos de outra pessoa é avisado, pela linha da D03 (task 26) e
 * pela desativação com destino (#141). O Gerente que passa é o autor e não recebe nada.
 */
describe('notificação · quem recebe a carteira ou os processos (task 98)', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
	})

	it('a carteira passada pela linha avisa o corretor que recebe, com quantos clientes, e leva à carteira dele', async () => {
		await gravar('transferir_carteira', CORRETOR_ID, {
			destinoId: OUTRO_CORRETOR,
			origemNome: 'Corretor de Teste',
			destinoNome: 'Outro Corretor',
			clientes: 12,
			negociacoes: 3,
			interesses: 1,
			visitas: 0,
			leads: 2,
		})

		const linhas = await notificacoes()
		expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[OUTRO_CORRETOR, 'CARTEIRA_RECEBIDA']])
		expect(linhas[0]).toMatchObject({
			titulo: 'Carteira recebida',
			descricao: 'A carteira de Corretor de Teste passou para você: 12 clientes e 2 leads',
			entidade: 'usuario',
			entidadeId: OUTRO_CORRETOR,
		})
		const alvo = { entidade: 'usuario', entidadeId: OUTRO_CORRETOR, clienteId: null }
		expect(caminhoNoHub(alvo, Papel.CORRETOR)).toBe('/dwhub/clientes')
	})

	it('a carteira só com leads da captura conta os leads, não "0 clientes" (review da #264)', async () => {
		const movidos = { clientes: 0, negociacoes: 0, interesses: 0, visitas: 0 }
		await gravar('transferir_carteira', CORRETOR_ID, {
			destinoId: OUTRO_CORRETOR,
			origemNome: 'Corretor de Teste',
			destinoNome: 'Outro Corretor',
			...movidos,
			leads: 2,
		})
		await gravar('transferir_carteira', CORRETOR_ID, {
			destinoId: OUTRO_CORRETOR,
			origemNome: 'Corretor de Teste',
			destinoNome: 'Outro Corretor',
			...movidos,
			clientes: 1,
			leads: 0,
		})

		expect((await notificacoes()).map(l => l.descricao).sort()).toEqual([
			'A carteira de Corretor de Teste passou para você: 1 cliente',
			'A carteira de Corretor de Teste passou para você: 2 leads',
		])
	})

	it('os processos passados pela linha avisam o correspondente que recebe, de quem vieram, e levam à fila dele', async () => {
		const outro = await criarCorrespondente({ nome: 'Rita Lima' })
		await gravar('redistribuir_processos', outro.id, {
			processoIds: [crypto.randomUUID(), crypto.randomUUID()],
			origemId: CORRESPONDENTE_ID,
			origemNome: 'Correspondente de Teste',
			destinoNome: 'Rita Lima',
		})

		const linhas = await notificacoes()
		expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[outro.id, 'PROCESSO_ATRIBUIDO']])
		expect(linhas[0]).toMatchObject({
			titulo: 'Processos recebidos',
			descricao: '2 processos passaram de Correspondente de Teste para você',
		})
		const alvo = { entidade: 'usuario', entidadeId: outro.id, clienteId: null }
		expect(caminhoNoHub(alvo, Papel.CORRESPONDENTE)).toBe('/dwhub/financiamentos')
	})

	it('pela lista (a tela 66/67, sem origem) também avisa, no singular', async () => {
		const outro = await criarCorrespondente()
		await gravar('redistribuir_processos', outro.id, { processoIds: [crypto.randomUUID()] })

		const [linha] = await notificacoes()
		expect(linha).toMatchObject({ destinatarioId: outro.id, descricao: '1 processo passou para você' })
	})

	it('a desativação com destino avisa quem recebe: a carteira do corretor e os processos do correspondente', async () => {
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
		await gravar('desativar_usuario', CORRETOR_ID, {
			ativo: false,
			destinoId: OUTRO_CORRETOR,
			destinoNome: 'Outro Corretor',
		})
		const outro = await criarCorrespondente()
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
		await gravar('desativar_usuario', CORRESPONDENTE_ID, {
			ativo: false,
			destinoId: outro.id,
			destinoNome: outro.nome,
			processoIds: [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()],
		})

		const linhas = await notificacoes()
		expect(linhas.map(l => [l.destinatarioId, l.tipo, l.descricao]).sort()).toEqual(
			[
				[OUTRO_CORRETOR, 'CARTEIRA_RECEBIDA', 'A carteira de Corretor de Teste passou para você'],
				[outro.id, 'PROCESSO_ATRIBUIDO', '3 processos passaram de Correspondente de Teste para você'],
			].sort(),
		)
	})

	it('desativar sem destino, reativar ou passar nenhum processo não avisa ninguém', async () => {
		await gravar('desativar_usuario', CORRETOR_ID, { ativo: false })
		await gravar('desativar_usuario', CORRETOR_ID, { ativo: true })
		const outro = await criarCorrespondente()
		await gravar('redistribuir_processos', outro.id, { processoIds: [] })
		expect(await notificacoes()).toHaveLength(0)
	})
})
