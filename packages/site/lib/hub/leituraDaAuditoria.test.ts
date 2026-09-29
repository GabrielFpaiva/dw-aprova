import { describe, expect, it } from 'bun:test'
import { alvoDoEvento, autorDoEvento, leituraDaAcao } from './leituraDaAuditoria'

const evento = (acao: string, dados: Record<string, unknown> = {}, cliente: string | null = null) => ({
	acao,
	entidade: 'interesse',
	cliente,
	dados,
})

describe('hub · como um evento da auditoria se lê (A12 e as abas Histórico)', () => {
	it('ação conhecida tem título e tipo; desconhecida aparece com o nome, no desenho neutro', () => {
		expect(leituraDaAcao('iniciar_negociacao')).toEqual({
			titulo: 'Negociação iniciada',
			tipo: 'NEGOCIACAO_INICIADA',
		})
		expect(leituraDaAcao('acao_que_nao_existe')).toEqual({
			titulo: 'acao que nao existe',
			tipo: 'CORRESPONDENTE_ATRIBUIDO',
		})
	})

	it('as ações do atendimento do cliente têm título próprio', () => {
		for (const acao of [
			'registrar_interesse',
			'avancar_interesse',
			'encerrar_interesse',
			'reagendar_visita',
			'cancelar_visita',
			'registrar_desfecho_da_visita',
			'registrar_aceite_da_simulacao',
			'registrar_contrato_assinado',
		])
			expect(leituraDaAcao(acao).titulo).not.toContain('_')
	})

	it('o alvo junta cliente, documento, motivo e a mudança, com os estados legíveis', () => {
		expect(
			alvoDoEvento(evento('devolver_documento', { tipo: 'RG_CPF', motivo: 'Foto borrada' }, 'Ana Paula')),
		).toBe('Ana Paula · rg e cpf · Foto borrada')
		expect(
			alvoDoEvento(evento('avancar_etapa', { de: 'INICIADA', para: 'FINANCIAMENTO_EM_ANDAMENTO' })),
		).toBe('iniciada → financiamento em andamento')
		expect(alvoDoEvento(evento('avancar_interesse', { unidadeId: 'u1', estado: 'CONTATO_REALIZADO' }))).toBe(
			'contato realizado',
		)
	})

	it('sem nada para dizer, o alvo é a entidade', () => {
		expect(alvoDoEvento(evento('iniciar_jornada'))).toBe('interesse')
	})

	it('o autor: a pessoa com o papel legível; sem pessoa, o cliente pelo app ou o sistema', () => {
		expect(autorDoEvento({ autor: 'Ana Corretora', papel: 'CORRETOR', autorTipo: 'USUARIO' })).toEqual({
			nome: 'Ana Corretora',
			perfil: 'Corretor',
		})
		expect(autorDoEvento({ autor: null, papel: null, autorTipo: 'CLIENTE' })).toEqual({
			nome: 'Cliente',
			perfil: 'pelo app',
		})
		expect(autorDoEvento({ autor: null, papel: null, autorTipo: 'SISTEMA' })).toEqual({
			nome: 'Sistema',
			perfil: null,
		})
	})
})
