import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	avisoDoForcar,
	conferirForcar,
	mensagemDoErroDoForcar,
	opcoesDoDestino,
	pedeResultadoDoCredito,
	previaDoForcar,
} from './forcarEtapa'

const ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('hub · o forçar de etapa da gerente (21/12)', () => {
	it('a prévia do avanço do processo lista as puladas e o que se preenche', () => {
		const previa = previaDoForcar('processo_caixa', 'DOCUMENTOS_RECEBIDOS', 'DOCUMENTACAO_ENVIADA')
		expect(previa?.direcao).toBe('AVANCAR')
		expect(previa?.puladas).toEqual(['Análise de crédito', 'Simulação', 'Aguardando assinatura'])
		expect(previa?.efeitos.join(' ')).toContain('aceite da simulação')
		expect(previa?.efeitos.join(' ')).toContain('documentos conferidos por fora')
	})

	it('a prévia da volta diz o que deixa de valer e que nada é apagado', () => {
		const previa = previaDoForcar('processo_caixa', 'EM_ANALISE', 'SIMULACAO')
		expect(previa?.direcao).toBe('VOLTAR')
		expect(previa?.puladas).toEqual(['Aguardando assinatura', 'Documentação enviada'])
		expect(previa?.efeitos.join(' ')).toContain('marcos da assinatura')
		expect(previa?.efeitos.join(' ')).toContain('protocolo')
		expect(previa?.efeitos.join(' ')).toContain('nenhum arquivo nem histórico é apagado')
		// da correção do banco, a análise fica no meio
		expect(previaDoForcar('processo_caixa', 'INCONFORME', 'CONFORME')?.puladas).toEqual([])
	})

	it('a negociação ao contrato avisa da conformidade, do financeiro e da venda', () => {
		const previa = previaDoForcar('negociacao', 'INICIADA', 'CONTRATO_ASSINADO')
		expect(previa?.puladas).toEqual(['Financiamento em andamento'])
		expect(previa?.efeitos.join(' ')).toContain('unidade, reservada')
		expect(previaDoForcar('negociacao', 'INICIADA', 'INICIADA')).toBeNull()
	})

	it('o crédito feito por fora: obrigatório na análise sem análise gravada, opcional depois, nada com ela', () => {
		expect(pedeResultadoDoCredito('processo_caixa', 'ANALISE_CREDITO', false)).toBe('obrigatorio')
		expect(pedeResultadoDoCredito('processo_caixa', 'SIMULACAO', false)).toBe('opcional')
		expect(pedeResultadoDoCredito('processo_caixa', 'SIMULACAO', true)).toBeNull()
		expect(pedeResultadoDoCredito('negociacao', 'CONTRATO_ASSINADO', false)).toBeNull()
	})

	it('confere destino, motivo aparado de 1 a 500 e o crédito obrigatório', () => {
		const vazio = { para: '', motivo: '', resultadoDoCredito: '' as const }
		expect(conferirForcar('lead', ID, vazio, false)).toEqual({ erro: 'Escolha a etapa de destino.' })
		expect(conferirForcar('lead', ID, { ...vazio, para: 'EM_AVALIACAO', motivo: '   ' }, false)).toEqual({
			erro: 'Escreva o motivo.',
		})
		expect(
			'erro' in
				conferirForcar('lead', ID, { ...vazio, para: 'EM_AVALIACAO', motivo: 'x'.repeat(501) }, false),
		).toBe(true)
		expect(
			conferirForcar('processo_caixa', ID, { ...vazio, para: 'ANALISE_CREDITO', motivo: 'por fora' }, false),
		).toEqual({ erro: 'Escolha o resultado da análise de crédito feita por fora.' })
		expect(
			conferirForcar(
				'processo_caixa',
				ID,
				{ para: 'ANALISE_CREDITO', motivo: '  por fora  ', resultadoDoCredito: 'APROVADO_30' },
				false,
			),
		).toEqual({
			corpo: {
				entidade: 'processo_caixa',
				id: ID,
				para: 'ANALISE_CREDITO',
				motivo: 'por fora',
				resultadoDoCredito: 'APROVADO_30',
			},
		})
	})

	it('rótulos, recusas e o aviso verde', () => {
		expect(opcoesDoDestino('negociacao', ['CONTRATO_ASSINADO'])).toEqual([
			{ valor: 'CONTRATO_ASSINADO', rotulo: 'Contrato assinado' },
		])
		expect(mensagemDoErroDoForcar(new ErroDaApi(409, 'VOLTA_APAGARIA_VENDA'))).toContain('venda gravada')
		expect(avisoDoForcar('VOLTAR', 'processo_caixa', 'SIMULACAO')).toBe(
			'Voltado para Simulação. O corretor e o correspondente do caso foram avisados.',
		)
	})
	it('a recusa de tela velha só diz que a tela foi atualizada quando a releitura deu certo', () => {
		const velha = new ErroDaApi(422, 'ETAPA_DE_DESTINO_INVALIDA')
		expect(mensagemDoErroDoForcar(velha, true)).toContain('A tela já foi atualizada.')
		const semReleitura = mensagemDoErroDoForcar(velha, false)
		expect(semReleitura).not.toContain('já foi atualizada')
		expect(semReleitura).toContain('Atualize a página para ver a situação de agora.')
		// a recusa que não é de tela velha não releu nem diz que releu
		expect(mensagemDoErroDoForcar(new ErroDaApi(409, 'VOLTA_APAGARIA_VENDA'), false)).not.toContain(
			'Atualize',
		)
	})
})
