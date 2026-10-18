import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	encerramentoComLinhaVelha,
	encerramentoFechaODialogo,
	liberacaoComLinhaVelha,
	mensagemDaLiberacao,
	mensagemDoContato,
	mensagemDoEncerramentoDoLead,
} from './errosDoLead'

const erro = (status: number, codigo: string | null) => new ErroDaApi(status, codigo)

describe('hub · o texto do erro ao liberar um lead (B03)', () => {
	/**
	 * Review da #183: desde a task 60 todo cliente nasce com lead, e o do app não tem jornada. A API nova
	 * responde `NADA_A_LIBERAR`, e o texto não manda avisar o Gerente: não há nada errado com o dado.
	 */
	it('lead sem o que liberar diz isso, sem mandar avisar o Gerente', () => {
		const texto = mensagemDaLiberacao(erro(409, 'NADA_A_LIBERAR'))
		// a tela relê a fila e fecha a B03 nesta recusa (re-review da #183): o texto não manda atualizar
		expect(texto).toBe('Este cliente não tem bloqueio a liberar.')
		expect(texto).not.toContain('Gerente')
	})

	it('lead sem jornada, da API de antes, mantém o aviso ao Gerente', () => {
		expect(mensagemDaLiberacao(erro(409, 'JORNADA_NAO_ENCONTRADA'))).toBe(
			'Este lead está sem jornada no app. Avise o Gerente antes de liberar.',
		)
	})

	it('cada código que a rota devolve tem o seu texto, e nenhum manda só "tentar de novo"', () => {
		for (const [status, codigo] of [
			[422, 'MOTIVO_OBRIGATORIO'],
			[409, 'TRANSICAO_INVALIDA'],
			[409, 'JORNADA_NAO_BLOQUEADA'],
			[409, 'NADA_A_LIBERAR'],
			[404, 'LEAD_NAO_ENCONTRADO'],
		] as const) {
			expect(mensagemDaLiberacao(erro(status, codigo))).not.toBe(
				'Não foi possível liberar agora. Tente de novo.',
			)
		}
	})

	/** Review da #177: o texto era do tempo do Serasa ("a consulta deste CPF ainda não terminou"). */
	it('a jornada que não está bloqueada diz que o cliente segue no app, sem falar de consulta', () => {
		const texto = mensagemDaLiberacao(erro(409, 'JORNADA_NAO_BLOQUEADA'))
		expect(texto).toBe('Este cliente já seguiu no app e não precisa de lead.')
		expect(texto).not.toContain('consulta')
	})

	it('só a recusa de linha velha relê e fecha o diálogo, e nenhuma delas manda atualizar a página', () => {
		const velhas = [
			[409, 'NADA_A_LIBERAR'],
			[409, 'JORNADA_NAO_BLOQUEADA'],
			[409, 'TRANSICAO_INVALIDA'],
			[404, 'LEAD_NAO_ENCONTRADO'],
		] as const
		for (const [status, codigo] of velhas) {
			expect(liberacaoComLinhaVelha(erro(status, codigo))).toBe(true)
			expect(mensagemDaLiberacao(erro(status, codigo))).not.toContain('Atualize')
		}
		// a falha depois do commit: a liberação pode já ter sido gravada, o diálogo não pode oferecer repetir
		expect(liberacaoComLinhaVelha(erro(500, 'AUDITORIA_NAO_REGISTRADA'))).toBe(true)
		expect(liberacaoComLinhaVelha(erro(500, 'SAIDA_INVALIDA'))).toBe(true)
		expect(liberacaoComLinhaVelha(erro(422, 'MOTIVO_OBRIGATORIO'))).toBe(false)
		expect(liberacaoComLinhaVelha(erro(409, 'JORNADA_NAO_ENCONTRADA'))).toBe(false)
		expect(liberacaoComLinhaVelha(erro(500, null))).toBe(false)
		expect(liberacaoComLinhaVelha(new TypeError('Failed to fetch'))).toBe(false)
	})

	it('o motivo vazio pede o motivo', () => {
		expect(mensagemDaLiberacao(erro(422, 'MOTIVO_OBRIGATORIO'))).toContain('motivo')
	})

	it('o que não é da rota é a falha genérica', () => {
		expect(mensagemDaLiberacao(erro(500, 'ERRO_INESPERADO'))).toBe(
			'Não foi possível liberar agora. Tente de novo.',
		)
		expect(mensagemDaLiberacao(new TypeError('Failed to fetch'))).toBe(
			'Não foi possível liberar agora. Tente de novo.',
		)
	})
})

describe('hub · o texto do erro ao registrar o contato de um lead (B02)', () => {
	it('o lead que mudou de situação pede para atualizar', () => {
		expect(mensagemDoContato(erro(409, 'TRANSICAO_INVALIDA'))).toContain('Atualize a página')
	})

	it('o lead que saiu da fila diz isso', () => {
		expect(mensagemDoContato(erro(404, 'LEAD_NAO_ENCONTRADO'))).toContain('não está mais')
	})

	it('liberar pelo contato aponta para o "Liberar"', () => {
		expect(mensagemDoContato(erro(422, 'LIBERACAO_EXIGE_MOTIVO'))).toContain('Liberar')
	})

	it('o resto é a falha genérica', () => {
		expect(mensagemDoContato(erro(500, null))).toBe('Não foi possível registrar o contato. Tente de novo.')
	})
})

/** Task 101 (item 3): encerrar o lead como Sem possibilidade na B02. As duas recusas relêem e fecham. */
describe('hub · o texto do erro ao encerrar um lead (B02)', () => {
	it('o lead que mudou de situação diz que a lista foi atualizada', () => {
		expect(mensagemDoEncerramentoDoLead(erro(409, 'TRANSICAO_INVALIDA'))).toBe(
			'Este lead mudou de situação. A lista foi atualizada.',
		)
	})

	it('o lead que saiu da fila diz que a lista foi atualizada', () => {
		expect(mensagemDoEncerramentoDoLead(erro(404, 'LEAD_NAO_ENCONTRADO'))).toBe(
			'Este lead não está mais na sua fila. A lista foi atualizada.',
		)
	})

	it('com a releitura caída, as duas mandam atualizar a página em vez de dizer que a lista mudou', () => {
		expect(mensagemDoEncerramentoDoLead(erro(409, 'TRANSICAO_INVALIDA'), false)).toBe(
			'Este lead mudou de situação. Atualize a página para ver a situação de agora.',
		)
		expect(mensagemDoEncerramentoDoLead(erro(404, 'LEAD_NAO_ENCONTRADO'), false)).toBe(
			'Este lead não está mais na sua fila. Atualize a página para ver a situação de agora.',
		)
	})

	it('o 403 de papel e a falha depois do commit vêm antes do mapa (textoGeralDaAcao)', () => {
		expect(mensagemDoEncerramentoDoLead(erro(403, 'NAO_AUTORIZADO'))).toBe(
			'Você não tem permissão para fazer isso.',
		)
	})

	it('o resto é a falha genérica', () => {
		expect(mensagemDoEncerramentoDoLead(erro(500, null))).toBe(
			'Não foi possível encerrar o lead. Tente de novo.',
		)
		expect(mensagemDoEncerramentoDoLead(new TypeError('Failed to fetch'), false)).toBe(
			'Não foi possível encerrar o lead. Tente de novo.',
		)
	})

	it('só as duas recusas de linha velha fecham o diálogo e relêem', () => {
		expect(encerramentoComLinhaVelha(erro(409, 'TRANSICAO_INVALIDA'))).toBe(true)
		expect(encerramentoComLinhaVelha(erro(404, 'LEAD_NAO_ENCONTRADO'))).toBe(true)
		expect(encerramentoComLinhaVelha(erro(500, null))).toBe(false)
		expect(encerramentoComLinhaVelha(new TypeError('Failed to fetch'))).toBe(false)
	})

	it('a falha depois do commit também fecha e relê: o lead pode já ter sido encerrado (revisão da PR B)', () => {
		expect(encerramentoFechaODialogo(erro(500, 'AUDITORIA_NAO_REGISTRADA'))).toBe(true)
		expect(encerramentoFechaODialogo(erro(500, 'SAIDA_INVALIDA'))).toBe(true)
		expect(encerramentoFechaODialogo(erro(409, 'TRANSICAO_INVALIDA'))).toBe(true)
		expect(encerramentoFechaODialogo(erro(404, 'LEAD_NAO_ENCONTRADO'))).toBe(true)
		expect(encerramentoFechaODialogo(erro(500, null))).toBe(false)
		expect(encerramentoFechaODialogo(new TypeError('Failed to fetch'))).toBe(false)
		expect(mensagemDoEncerramentoDoLead(erro(500, 'AUDITORIA_NAO_REGISTRADA'), true)).toBe(
			'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo.',
		)
	})
})
