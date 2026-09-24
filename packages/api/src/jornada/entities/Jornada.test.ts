import { describe, expect, it } from 'bun:test'
import { EstadoJornada, TelaId, TipoRenda } from '@jornada/enums'
import { BaseError } from '@shared/types/BaseError'
import { Jornada, type JornadaProps } from './Jornada'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

// Escrito à mão de propósito. A entidade deriva o mesmo conjunto percorrendo TRANSICOES;
// se o teste importasse aquele cálculo, os dois erravam juntos e calados.
const ESTADOS_COM_RENDA: EstadoJornada[] = [
	EstadoJornada.TIPO_RENDA_ESCOLHIDO,
	EstadoJornada.DOCUMENTOS_PENDENTES,
	EstadoJornada.EM_ANALISE,
	EstadoJornada.APROVADA,
	EstadoJornada.PENDENTE,
	EstadoJornada.RECUSADA,
	EstadoJornada.CONTA_LIBERADA,
	EstadoJornada.CONTA_CRIADA,
]

const novaJornada = () => Jornada.create({ clienteId: CLIENTE_ID })

const ateIdentidadeConfirmada = () => {
	const j = novaJornada()
	j.serasaLiberou()
	j.documentoEnviado()
	j.faceConfirmada()
	return j
}

const ateEmAnalise = (tipo: TipoRenda) => {
	const j = ateIdentidadeConfirmada()
	j.escolherTipoRenda(tipo)
	for (let i = 0; i < 4; i++) j.registrarDocumentoDeRenda()
	j.enviarParaAnalise()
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

		it('exige quatro documentos de renda', () => {
			expect(novaJornada().documentosExigidos).toBe(4)
		})

		it('começa sem tipo de renda', () => {
			expect(novaJornada().tipoRenda).toBeNull()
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

			expect(j.telaAtual()).toBe(TelaId.IDENTIDADE_INTRO)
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
		it('registra o tipo de renda escolhido', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.CLT)
			expect(j.tipoRenda).toBe(TipoRenda.CLT)
			expect(j.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		})

		it('conta cada documento de renda enviado', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.CLT)
			j.registrarDocumentoDeRenda()
			j.registrarDocumentoDeRenda()
			expect(j.documentosEnviados).toBe(2)
			expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		})

		it('não deixa enviar documento sem escolher o tipo de renda', () => {
			const j = ateIdentidadeConfirmada()
			expect(() => j.registrarDocumentoDeRenda()).toThrow(BaseError)
		})

		it('não deixa mandar para análise com documento faltando', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.AUTONOMO)
			j.registrarDocumentoDeRenda()
			expect(() => j.enviarParaAnalise()).toThrow(BaseError)
		})

		it('manda para análise com os quatro documentos', () => {
			expect(ateEmAnalise(TipoRenda.CLT).estado).toBe(EstadoJornada.EM_ANALISE)
		})

		it('não conta mais que quatro documentos', () => {
			expect(ateEmAnalise(TipoRenda.CLT).documentosEnviados).toBe(4)
		})
	})

	describe('desfecho da pré-aprovação', () => {
		it('aprovada libera a criação da conta', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoAprovada()
			expect(j.estado).toBe(EstadoJornada.CONTA_LIBERADA)
		})

		it('pendente volta para os documentos', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoPendente()
			expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		})

		it('pendente devolve uma vaga de documento', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoPendente()
			expect(j.documentosEnviados).toBe(3)
		})

		it('recusada encerra a jornada', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoRecusada()
			expect(j.estado).toBe(EstadoJornada.RECUSADA)
		})

		it('não deixa criar conta com pré-aprovação recusada', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoRecusada()
			expect(() => j.contaCriada()).toThrow(BaseError)
		})

		it('conta criada encerra o onboarding', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoAprovada()
			j.contaCriada()
			expect(j.estado).toBe(EstadoJornada.CONTA_CRIADA)
		})
	})

	describe('telaAtual', () => {
		it('CPF_INFORMADO abre a tela de análise', () => {
			expect(novaJornada().telaAtual()).toBe(TelaId.ANALISANDO)
		})

		it('BLOQUEADO_CORRETOR abre o resultado que precisa avaliar', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			expect(j.telaAtual()).toBe(TelaId.RESULTADO_PRECISA_AVALIAR)
		})

		it('FACE_FALHOU abre a tela de tentar de novo', () => {
			const j = novaJornada()
			j.serasaLiberou()
			j.documentoEnviado()
			j.faceFalhou()
			expect(j.telaAtual()).toBe(TelaId.FACE_NAO_DEU_CERTO)
		})

		it('CLT recém-escolhido abre a lista de contracheques', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.CLT)
			expect(j.telaAtual()).toBe(TelaId.DOCUMENTOS_CLT)
		})

		it('autônomo recém-escolhido abre a lista de extratos', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.AUTONOMO)
			expect(j.telaAtual()).toBe(TelaId.DOCUMENTOS_AUTONOMO)
		})

		it('autônomo com documento pendente continua na lista de extratos', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.AUTONOMO)
			j.registrarDocumentoDeRenda()
			expect(j.telaAtual()).toBe(TelaId.DOCUMENTOS_AUTONOMO)
		})

		it('CONTA_CRIADA manda para Explorar', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoAprovada()
			j.contaCriada()
			expect(j.telaAtual()).toBe(TelaId.EXPLORAR)
		})

		it('devolve uma tela para todos os estados', () => {
			for (const estado of Object.values(EstadoJornada)) {
				const j = Jornada.restore({
					id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
					clienteId: CLIENTE_ID,
					estado,
					tipoRenda: ESTADOS_COM_RENDA.includes(estado) ? TipoRenda.CLT : null,
					documentosEnviados: 0,
				})
				expect(Object.values(TelaId)).toContain(j.telaAtual())
			}
		})
	})

	describe('restore', () => {
		it('reconstrói mantendo o estado e o id', () => {
			const j = Jornada.restore({
				id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				tipoRenda: TipoRenda.AUTONOMO,
				documentosEnviados: 4,
			})

			expect(j.id.value).toBe('9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60')
			expect(j.estado).toBe(EstadoJornada.EM_ANALISE)
			expect(j.documentosEnviados).toBe(4)
		})
	})

	// Uma linha corrompida no banco ressuscitava sem reclamar e só quebrava numa transição
	// adiante, longe da causa. `restore` agora valida o que `create` e os métodos garantem.
	describe('restore recusa linha corrompida', () => {
		const props = (over: Partial<JornadaProps> = {}): JornadaProps => ({
			id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
			clienteId: CLIENTE_ID,
			estado: EstadoJornada.EM_ANALISE,
			tipoRenda: TipoRenda.CLT,
			documentosEnviados: 4,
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

		it('recusa tipo de renda que não existe', () => {
			esperaCorrompida({ tipoRenda: 'PIX' as TipoRenda })
		})

		it('recusa documentos enviados negativo', () => {
			esperaCorrompida({ documentosEnviados: -1 })
		})

		it('recusa documentos enviados acima do exigido', () => {
			esperaCorrompida({ documentosEnviados: 5 })
		})

		it('recusa documentos enviados fracionado', () => {
			esperaCorrompida({ documentosEnviados: 1.5 })
		})

		// A renda é escolhida ao entrar em TIPO_RENDA_ESCOLHIDO e nunca é limpa depois.
		// Os dois lados são impossíveis pelos métodos, então os dois são corrupção.
		it('recusa renda escolhida antes de TIPO_RENDA_ESCOLHIDO', () => {
			esperaCorrompida({
				estado: EstadoJornada.CPF_INFORMADO,
				tipoRenda: TipoRenda.CLT,
				documentosEnviados: 0,
			})
		})

		it('recusa renda ausente em DOCUMENTOS_PENDENTES', () => {
			esperaCorrompida({ estado: EstadoJornada.DOCUMENTOS_PENDENTES, tipoRenda: null })
		})

		it('aceita a linha íntegra que o banco escreve de verdade', () => {
			expect(Jornada.restore(props()).estado).toBe(EstadoJornada.EM_ANALISE)
			expect(
				Jornada.restore(
					props({ estado: EstadoJornada.CPF_INFORMADO, tipoRenda: null, documentosEnviados: 0 }),
				).estado,
			).toBe(EstadoJornada.CPF_INFORMADO)
		})
	})
})
