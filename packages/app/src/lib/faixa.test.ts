import { describe, expect, it } from 'bun:test'
import { EstadoJornada } from '../../../api/src/jornada/enums/EstadoJornada'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'
import { faixaDoExplorar, TEXTO_DA_FAIXA } from './faixa'

describe('a faixa do explorar vem do estado (task 85, frente 4)', () => {
	it('sem a Didit, quem espera a identidade vê "Em breve"', () => {
		for (const estado of [
			EstadoJornada.PODE_CONTINUAR,
			EstadoJornada.DOCUMENTO_ENVIADO,
			EstadoJornada.FACE_FALHOU,
		])
			expect(faixaDoExplorar({ estado, telaAtual: TelaId.EXPLORAR })).toBe('IDENTIDADE_EM_BREVE')
	})

	it('com a Didit, o explorar aberto pela seta das telas 04 chama de volta à identidade (coordenador, 20/10)', () => {
		for (const [estado, telaAtual] of [
			[EstadoJornada.PODE_CONTINUAR, TelaId.IDENTIDADE_INTRO],
			[EstadoJornada.FACE_FALHOU, TelaId.FACE_NAO_DEU_CERTO],
			// a jornada antiga parada no documento: a guarda a leva à 04A, como as outras duas
			[EstadoJornada.DOCUMENTO_ENVIADO, TelaId.FACE_PREPARANDO],
		])
			expect(faixaDoExplorar({ estado, telaAtual })).toBe('CONFIRME_A_IDENTIDADE')
	})

	it('em análise e recusada têm a faixa delas', () => {
		expect(faixaDoExplorar({ estado: EstadoJornada.EM_ANALISE, telaAtual: TelaId.EXPLORAR })).toBe(
			'EM_ANALISE',
		)
		expect(faixaDoExplorar({ estado: EstadoJornada.RECUSADA, telaAtual: TelaId.EXPLORAR })).toBe('RECUSADA')
	})

	it('conta criada, bloqueio e estado que o app não conhece não mostram faixa', () => {
		expect(faixaDoExplorar({ estado: EstadoJornada.CONTA_CRIADA, telaAtual: TelaId.EXPLORAR })).toBeNull()
		expect(
			faixaDoExplorar({ estado: EstadoJornada.BLOQUEADO_CORRETOR, telaAtual: TelaId.EXPLORAR }),
		).toBeNull()
		expect(faixaDoExplorar({ estado: 'ESTADO_NOVO_DA_API', telaAtual: TelaId.EXPLORAR })).toBeNull()
	})

	it('os textos são os da spec e do pen', () => {
		expect(TEXTO_DA_FAIXA.CONFIRME_A_IDENTIDADE).toBe('Confirme sua identidade para continuar.')
		expect(TEXTO_DA_FAIXA.IDENTIDADE_EM_BREVE).toBe(
			'Em breve você confirma sua identidade por aqui. Enquanto isso, veja os imóveis.',
		)
		expect(TEXTO_DA_FAIXA.EM_ANALISE).toBe(
			'Estamos analisando seus documentos. A gente avisa por e-mail quando sair.',
		)
		expect(TEXTO_DA_FAIXA.RECUSADA).toBe(
			'Por enquanto não conseguimos concluir a sua pré-aprovação. Sua corretora vai falar com você.',
		)
	})
})
