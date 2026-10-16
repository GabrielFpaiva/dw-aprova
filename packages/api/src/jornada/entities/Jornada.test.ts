import { describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { BaseError } from '@shared/types/BaseError'
import { Jornada, type JornadaProps } from './Jornada'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

const novaJornada = () => Jornada.create({ clienteId: CLIENTE_ID })

const ateIdentidadeConfirmada = () => {
	const j = novaJornada()
	j.serasaLiberou()
	j.documentoEnviado()
	j.faceConfirmada()
	return j
}

const ateEmAnalise = () => {
	const j = ateIdentidadeConfirmada()
	j.rendaInformada(TipoRenda.FORMAL)
	for (let i = 0; i < 2; i++) j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
	j.enviarParaAnalise(TipoRenda.FORMAL)
	return j
}

describe('Jornada', () => {
	describe('create', () => {
		it('nasce em CPF_INFORMADO', () => {
			expect(novaJornada().estado).toBe(EstadoJornada.CPF_INFORMADO)
		})

		it('guarda o cliente', () => {
			expect(novaJornada().clienteId.value).toBe(CLIENTE_ID)
		})

		it('começa sem documento de renda enviado', () => {
			expect(novaJornada().documentosEnviados).toBe(0)
		})

		it('o formal exige dois contracheques', () => {
			expect(novaJornada().documentosExigidos(TipoRenda.FORMAL)).toBe(2)
		})
	})

	describe('consulta ao Serasa', () => {
		it('libera para a confirmação de identidade', () => {
			const j = novaJornada()
			j.serasaLiberou()
			expect(j.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		})

		it('bloqueia e encaminha ao corretor', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			expect(j.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
		})

		it('não deixa liberar duas vezes', () => {
			const j = novaJornada()
			j.serasaLiberou()
			expect(() => j.serasaLiberou()).toThrow(BaseError)
		})

		it('não deixa sair de BLOQUEADO_CORRETOR', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			expect(() => j.documentoEnviado()).toThrow(BaseError)
		})

		it('não desbloqueia quem já foi bloqueado: o caminho de volta é o do corretor', () => {
			const j = novaJornada()
			j.serasaBloqueou()

			let capturado: unknown
			try {
				j.serasaLiberou()
			} catch (error) {
				capturado = error
			}

			expect((capturado as BaseError).code).toBe('TRANSICAO_INVALIDA')
			expect(j.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
		})
	})

	describe('liberação pelo corretor', () => {
		it('devolve o bloqueado para a confirmação de identidade', () => {
			const j = novaJornada()
			j.serasaBloqueou()

			j.liberadaPeloCorretor()

			expect(j.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		})

		it('a tela volta a ser a da identidade', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			j.liberadaPeloCorretor()

			expect(j.telaAtual(null)).toBe(TelaId.IDENTIDADE_INTRO)
		})

		it('não libera quem não está bloqueado', () => {
			const j = novaJornada()

			expect(() => j.liberadaPeloCorretor()).toThrow(BaseError)
		})

		it('não libera duas vezes', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			j.liberadaPeloCorretor()

			expect(() => j.liberadaPeloCorretor()).toThrow(BaseError)
		})
	})

	describe('liberação sem consulta', () => {
		it('vai de CPF_INFORMADO para PODE_CONTINUAR', () => {
			const j = novaJornada()
			j.liberadaSemConsulta()

			expect(j.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		})

		it('só a partir de CPF_INFORMADO: não serve para o bloqueio nem para quem já andou', () => {
			const bloqueada = novaJornada()
			bloqueada.serasaBloqueou()
			expect(() => bloqueada.liberadaSemConsulta()).toThrow(BaseError)

			const liberada = novaJornada()
			liberada.serasaLiberou()
			expect(() => liberada.liberadaSemConsulta()).toThrow(BaseError)
		})
	})

	describe('confirmação de identidade', () => {
		it('vai de PODE_CONTINUAR para DOCUMENTO_ENVIADO', () => {
			const j = novaJornada()
			j.serasaLiberou()
			j.documentoEnviado()
			expect(j.estado).toBe(EstadoJornada.DOCUMENTO_ENVIADO)
		})

		it('confirma a face e chega a IDENTIDADE_CONFIRMADA', () => {
			expect(ateIdentidadeConfirmada().estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		})

		it('face que falha vai para FACE_FALHOU', () => {
			const j = novaJornada()
			j.serasaLiberou()
			j.documentoEnviado()
			j.faceFalhou()
			expect(j.estado).toBe(EstadoJornada.FACE_FALHOU)
		})

		it('deixa tentar a face de novo depois de falhar', () => {
			const j = novaJornada()
			j.serasaLiberou()
			j.documentoEnviado()
			j.faceFalhou()
			j.faceConfirmada()
			expect(j.estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		})

		it('não deixa confirmar a face antes de enviar o documento', () => {
			const j = novaJornada()
			j.serasaLiberou()
			expect(() => j.faceConfirmada()).toThrow(BaseError)
		})
	})

	describe('pré-aprovação', () => {
		it('o passo da renda leva a TIPO_RENDA_ESCOLHIDO; a renda em si é do cliente', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			expect(j.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		})

		it('conta cada documento de renda enviado', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
			j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
			expect(j.documentosEnviados).toBe(2)
			expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		})

		it('não deixa enviar documento sem passar pelo passo da renda', () => {
			const j = ateIdentidadeConfirmada()
			expect(() => j.registrarDocumentoDeRenda(TipoRenda.FORMAL)).toThrow(BaseError)
		})

		it('não deixa mandar para análise com documento faltando', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
			expect(() => j.enviarParaAnalise(TipoRenda.FORMAL)).toThrow(BaseError)
		})

		it('manda para análise com os dois contracheques', () => {
			expect(ateEmAnalise().estado).toBe(EstadoJornada.EM_ANALISE)
		})

		it('não conta mais que dois contracheques', () => {
			expect(ateEmAnalise().documentosEnviados).toBe(2)
		})
	})

	describe('desfecho da pré-aprovação', () => {
		it('aprovada libera a criação da conta', () => {
			const j = ateEmAnalise()
			j.preAprovacaoAprovada()
			expect(j.estado).toBe(EstadoJornada.CONTA_LIBERADA)
		})

		it('pendente volta para os documentos', () => {
			const j = ateEmAnalise()
			j.preAprovacaoPendente()
			expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		})

		it('pendente devolve uma vaga de documento', () => {
			const j = ateEmAnalise()
			j.preAprovacaoPendente()
			expect(j.documentosEnviados).toBe(1)
		})

		it('recusada encerra a jornada', () => {
			const j = ateEmAnalise()
			j.preAprovacaoRecusada()
			expect(j.estado).toBe(EstadoJornada.RECUSADA)
		})

		it('não deixa criar conta com pré-aprovação recusada', () => {
			const j = ateEmAnalise()
			j.preAprovacaoRecusada()
			expect(() => j.contaCriada()).toThrow(BaseError)
		})

		it('conta criada encerra o onboarding', () => {
			const j = ateEmAnalise()
			j.preAprovacaoAprovada()
			j.contaCriada()
			expect(j.estado).toBe(EstadoJornada.CONTA_CRIADA)
		})
	})

	describe('telaAtual', () => {
		it('CPF_INFORMADO abre a tela de análise', () => {
			expect(novaJornada().telaAtual(null)).toBe(TelaId.ANALISANDO)
		})

		/**
		 * Task 85 (reunião de 08/10): o cliente que espera outra pessoa (a análise da pré-aprovação, ou o
		 * corretor liberar o bloqueio do bureau de antes da task 58) não fica parado numa tela de espera.
		 * Ele vai explorar os imóveis e registrar interesse. A negociação segue com as travas dela: a
		 * BLOQUEADO_CORRETOR não abre (`exigirCreditoLiberado`); a análise de crédito é etapa do processo.
		 */
		it('BLOQUEADO_CORRETOR não prende o cliente: ele vai explorar os imóveis', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			expect(j.telaAtual(null)).toBe(TelaId.EXPLORAR)
		})

		it('EM_ANALISE não prende o cliente na tela de análise: ele vai explorar os imóveis', () => {
			expect(ateEmAnalise().telaAtual(TipoRenda.FORMAL)).toBe(TelaId.EXPLORAR)
			expect(ateEmAnalise().telaAtual(TipoRenda.INFORMAL)).toBe(TelaId.EXPLORAR)
		})

		it('nenhum estado devolve tela de espera por outra pessoa (05G em análise, 07 precisa avaliar)', () => {
			for (const estado of Object.values(EstadoJornada)) {
				const j = Jornada.restore({
					id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
					clienteId: CLIENTE_ID,
					estado,
					documentosEnviados: 0,
				})
				for (const renda of [null, ...Object.values(TipoRenda)]) {
					expect([TelaId.PREAPROVACAO_EM_ANALISE, TelaId.RESULTADO_PRECISA_AVALIAR]).not.toContain(
						j.telaAtual(renda),
					)
				}
			}
		})

		it('FACE_FALHOU abre a tela de tentar de novo', () => {
			const j = novaJornada()
			j.serasaLiberou()
			j.documentoEnviado()
			j.faceFalhou()
			expect(j.telaAtual(null)).toBe(TelaId.FACE_NAO_DEU_CERTO)
		})

		it('formal, e formal e informal, abrem a lista de contracheques', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			expect(j.telaAtual(TipoRenda.FORMAL)).toBe(TelaId.DOCUMENTOS_CLT)
			expect(j.telaAtual(TipoRenda.FORMAL_E_INFORMAL)).toBe(TelaId.DOCUMENTOS_CLT)
		})

		it('CONTA_CRIADA manda para Explorar', () => {
			const j = ateEmAnalise()
			j.preAprovacaoAprovada()
			j.contaCriada()
			expect(j.telaAtual(TipoRenda.FORMAL)).toBe(TelaId.EXPLORAR)
		})

		it('devolve uma tela para todos os estados', () => {
			for (const estado of Object.values(EstadoJornada)) {
				const j = Jornada.restore({
					id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
					clienteId: CLIENTE_ID,
					estado,
					documentosEnviados: 0,
				})
				expect(Object.values(TelaId)).toContain(j.telaAtual(null))
			}
		})
	})

	describe('documentos da entrada pela renda (task 29, frente 2)', () => {
		it('o informal não tem documento: ao escolher a renda, a lista está completa e ele vai explorar', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.INFORMAL)
			expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
			expect(j.documentosExigidos(TipoRenda.INFORMAL)).toBe(0)
			expect(j.telaAtual(TipoRenda.INFORMAL)).toBe(TelaId.EXPLORAR)
		})

		it('o informal não manda documento de renda e segue para análise com 0', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.INFORMAL)
			j.enviarParaAnalise(TipoRenda.INFORMAL)
			expect(j.estado).toBe(EstadoJornada.EM_ANALISE)
		})

		it('o formal e as duas rendas completam com 2 contracheques', () => {
			for (const renda of [TipoRenda.FORMAL, TipoRenda.FORMAL_E_INFORMAL]) {
				const j = ateIdentidadeConfirmada()
				j.rendaInformada(renda)
				expect(j.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
				expect(j.telaAtual(renda)).toBe(TelaId.DOCUMENTOS_CLT)
				j.registrarDocumentoDeRenda(renda)
				expect(j.telaAtual(renda)).toBe(TelaId.DOCUMENTOS_CLT)
				j.registrarDocumentoDeRenda(renda)
				expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
				expect(j.telaAtual(renda)).toBe(TelaId.EXPLORAR)
			}
		})

		it('o reenvio depois de 2 não passa de 2', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			for (let i = 0; i < 3; i++) j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
			expect(j.documentosEnviados).toBe(2)
		})

		it('o formal com 1 não vai para análise', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
			expect(() => j.enviarParaAnalise(TipoRenda.FORMAL)).toThrow(BaseError)
		})

		it('confirmação que chega com a renda já informal não apaga o que foi contado', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
			j.registrarDocumentoDeRenda(TipoRenda.INFORMAL)
			expect(j.documentosEnviados).toBe(1)
			expect(j.telaAtual(TipoRenda.FORMAL)).toBe(TelaId.DOCUMENTOS_CLT)
		})

		it('formal no app e informal no Hub antes do primeiro envio: a lista está completa e ele vai explorar', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			expect(j.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
			expect(j.telaAtual(TipoRenda.INFORMAL)).toBe(TelaId.EXPLORAR)
			expect(j.telaAtual(TipoRenda.FORMAL)).toBe(TelaId.DOCUMENTOS_CLT)
		})

		it('a renda trocada no Hub de informal para formal volta a pedir os 2 contracheques', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.INFORMAL)
			expect(j.telaAtual(TipoRenda.FORMAL)).toBe(TelaId.DOCUMENTOS_CLT)
			j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
			j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
			expect(j.telaAtual(TipoRenda.FORMAL)).toBe(TelaId.EXPLORAR)
		})
	})

	describe('restore', () => {
		it('reconstrói mantendo o estado e o id', () => {
			const j = Jornada.restore({
				id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				documentosEnviados: 2,
			})

			expect(j.id.value).toBe('9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60')
			expect(j.estado).toBe(EstadoJornada.EM_ANALISE)
			expect(j.documentosEnviados).toBe(2)
		})
	})

	// Uma linha corrompida no banco ressuscitava sem reclamar e só quebrava numa transição
	// adiante, longe da causa. `restore` agora valida o que `create` e os métodos garantem.
	describe('restore recusa linha corrompida', () => {
		const props = (over: Partial<JornadaProps> = {}): JornadaProps => ({
			id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
			clienteId: CLIENTE_ID,
			estado: EstadoJornada.EM_ANALISE,
			documentosEnviados: 2,
			...over,
		})

		const esperaCorrompida = (over: Partial<JornadaProps>) => {
			try {
				Jornada.restore(props(over))
			} catch (erro) {
				expect(erro).toBeInstanceOf(BaseError)
				expect((erro as BaseError).code).toBe('JORNADA_CORROMPIDA')
				return
			}
			throw new Error('restore aceitou props corrompida')
		}

		it('recusa estado que não existe', () => {
			esperaCorrompida({ estado: 'ENVIADO_PARA_O_LIMBO' as EstadoJornada })
		})

		it('recusa documentos enviados negativo', () => {
			esperaCorrompida({ documentosEnviados: -1 })
		})

		it('recusa documentos enviados acima do exigido', () => {
			esperaCorrompida({ documentosEnviados: 3 })
		})

		it('recusa documentos enviados fracionado', () => {
			esperaCorrompida({ documentosEnviados: 1.5 })
		})

		// A renda saiu da jornada (spec 2026-09-28): estado de documento sem campo de renda é linha íntegra.
		it('aceita jornada em DOCUMENTOS_PENDENTES, que não guarda mais renda', () => {
			expect(
				Jornada.restore(props({ estado: EstadoJornada.DOCUMENTOS_PENDENTES, documentosEnviados: 2 })).estado,
			).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		})

		it('aceita a linha íntegra que o banco escreve de verdade', () => {
			expect(Jornada.restore(props()).estado).toBe(EstadoJornada.EM_ANALISE)
			expect(
				Jornada.restore(props({ estado: EstadoJornada.CPF_INFORMADO, documentosEnviados: 0 })).estado,
			).toBe(EstadoJornada.CPF_INFORMADO)
		})
	})
})
