import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	avisoDoForcar,
	BLOQUEIO_DO_FORCAR,
	conferirForcar,
	digitadoVazio,
	FORCAR_COM_TELA_VELHA,
	mensagemDoErroDoForcar,
	opcoesDoDestino,
	pedeEnvioForcado,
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

	it('confere destino, motivo aparado de 1 a 500 e o crédito obrigatório, e manda a etapa e a direção da tela', () => {
		const vazio = { ...digitadoVazio(), para: '', motivo: '' }
		const lead = { de: 'NOVO', direcao: 'AVANCAR' as const, temCredito: false, pedemEnvio: [] }
		const processo = { ...lead, de: 'DOCUMENTOS_RECEBIDOS' }
		expect(conferirForcar('lead', ID, vazio, lead)).toEqual({ erro: 'Escolha a etapa de destino.' })
		expect(conferirForcar('lead', ID, { ...vazio, para: 'EM_AVALIACAO', motivo: '   ' }, lead)).toEqual({
			erro: 'Escreva o motivo.',
		})
		expect(
			'erro' in conferirForcar('lead', ID, { ...vazio, para: 'EM_AVALIACAO', motivo: 'x'.repeat(501) }, lead),
		).toBe(true)
		expect(
			conferirForcar(
				'processo_caixa',
				ID,
				{ ...vazio, para: 'ANALISE_CREDITO', motivo: 'por fora' },
				processo,
			),
		).toEqual({ erro: 'Escolha o resultado da análise de crédito feita por fora.' })
		expect(
			conferirForcar(
				'processo_caixa',
				ID,
				{ ...vazio, para: 'ANALISE_CREDITO', motivo: '  por fora  ', resultadoDoCredito: 'APROVADO_30' },
				processo,
			),
		).toEqual({
			corpo: {
				entidade: 'processo_caixa',
				id: ID,
				// revisão da #441: a etapa que a tela mostrava e a direção pedida, para a API recusar a tela velha
				de: 'DOCUMENTOS_RECEBIDOS',
				direcao: 'AVANCAR',
				para: 'ANALISE_CREDITO',
				motivo: 'por fora',
				resultadoDoCredito: 'APROVADO_30',
			},
		})
	})

	it('o avanço que passa pelo envio sem envio registrado não pede nada; o protocolo é opcional (revisão da #441)', () => {
		const tela = {
			de: 'SIMULACAO',
			direcao: 'AVANCAR' as const,
			temCredito: true,
			pedemEnvio: ['DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'CONFORME'],
		}
		const digitado = { ...digitadoVazio(), para: 'EM_ANALISE', motivo: 'por fora' }
		// sem protocolo, passa e o corpo vai sem ele: a API grava a data de agora
		const semNada = conferirForcar('processo_caixa', ID, digitado, tela)
		expect('corpo' in semNada && semNada.corpo).not.toHaveProperty('protocolo')
		expect('corpo' in semNada).toBe(true)
		const com = conferirForcar('processo_caixa', ID, { ...digitado, protocolo: ' CX-1 ' }, tela)
		expect('corpo' in com && com.corpo.protocolo).toBe('CX-1')
		expect(
			conferirForcar('processo_caixa', ID, { ...digitado, protocolo: 'x'.repeat(201) }, tela),
		).toMatchObject({
			campo: 'protocolo',
		})
		// antes do envio, o protocolo digitado não vai
		const antes = conferirForcar(
			'processo_caixa',
			ID,
			{ ...digitado, para: 'AGUARDANDO_ASSINATURA', protocolo: 'CX-1' },
			tela,
		)
		expect('corpo' in antes && antes.corpo.protocolo).toBeUndefined()
		expect(pedeEnvioForcado({ direcao: 'AVANCAR', pedemEnvio: [] }, 'EM_ANALISE')).toBe(false)
		expect(pedeEnvioForcado({ direcao: 'VOLTAR', pedemEnvio: ['EM_ANALISE'] }, 'EM_ANALISE')).toBe(false)
	})

	it('rótulos, recusas e o aviso verde', () => {
		expect(opcoesDoDestino('negociacao', ['CONTRATO_ASSINADO'])).toEqual([
			{ valor: 'CONTRATO_ASSINADO', rotulo: 'Contrato assinado' },
		])
		expect(mensagemDoErroDoForcar(new ErroDaApi(409, 'VOLTA_APAGARIA_VENDA'))).toContain('venda gravada')
		expect(avisoDoForcar('VOLTAR', 'processo_caixa', 'SIMULACAO', ['CORRETOR', 'CORRESPONDENTE'])).toBe(
			'Voltado para Simulação. O corretor e o correspondente do caso foram avisados.',
		)
		// revisão da #441: só quem a API avisa; sem correspondente, ele não aparece
		expect(avisoDoForcar('AVANCAR', 'processo_caixa', 'SIMULACAO', ['CORRETOR'])).toBe(
			'Avançado para Simulação. O corretor do caso foi avisado.',
		)
		expect(avisoDoForcar('AVANCAR', 'lead', 'EM_AVALIACAO', [])).toBe('Avançado para Em avaliação.')
		expect(mensagemDoErroDoForcar(new ErroDaApi(409, 'ETAPA_MUDOU'))).toContain('A etapa mudou')
		expect(FORCAR_COM_TELA_VELHA.has('ETAPA_MUDOU')).toBe(true)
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

/** Segunda revisão da #441: a correção aberta tira os destinos, e o texto manda ao "Corrigido" que a tela agora tem. */
describe('hub · forçar com a correção aberta', () => {
	it('o porquê e a recusa apontam o "Corrigido", e a recusa conta como tela velha', () => {
		expect(BLOQUEIO_DO_FORCAR.CORRECAO_EM_ABERTO).toContain('Corrigido')
		const recusa = mensagemDoErroDoForcar(new ErroDaApi(409, 'CORRECAO_EM_ABERTO'))
		expect(recusa).toContain('"Corrigido"')
		expect(recusa).not.toContain('Marque-a como feita')
		expect(FORCAR_COM_TELA_VELHA.has('CORRECAO_EM_ABERTO')).toBe(true)
		// o texto da tela não diz o nome do banco (o glossário do site)
		expect(BLOQUEIO_DO_FORCAR.CORRECAO_EM_ABERTO).not.toMatch(/caixa/i)
	})
})
