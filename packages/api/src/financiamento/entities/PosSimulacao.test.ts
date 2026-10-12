import { describe, expect, it } from 'bun:test'
import { Banco, EtapaProcesso as E } from '../enums'
import { ProcessoCaixa } from './index'

const id = () => crypto.randomUUID()
const chave = (processoId: string) => `formulario/${processoId}/${id()}.pdf`

/** Um processo parado onde a 03 começa: o corretor registrou o aceite e a etapa é a de assinatura. */
function aguardandoAssinatura() {
	const p = ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
	p.registrarAnaliseDeCredito('APROVADO_30' as never, null, id())
	p.registrarSimulacao()
	p.registrarAceite(id())
	return p
}

describe('Etapa pós-simulação (task 03): os quatro marcos', () => {
	it('o aceite guarda quando e quem, e leva a AGUARDANDO_ASSINATURA', () => {
		const corretor = id()
		const p = ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
		p.registrarAnaliseDeCredito('APROVADO_30' as never, null, id())
		p.registrarSimulacao()
		p.registrarAceite(corretor)
		expect(p.etapa).toBe(E.AGUARDANDO_ASSINATURA)
		expect(p.marcos.aceite?.por).toBe(corretor)
		expect(p.marcos.aceite?.em).toBeInstanceOf(Date)
	})

	it('o aceite fora da simulação continua recusado', () => {
		const p = ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
		expect(() => p.registrarAceite(id())).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
	})

	describe('marco 2: o correspondente libera o formulário', () => {
		it('guarda o arquivo, quando e quem', () => {
			const p = aguardandoAssinatura()
			const correspondente = id()
			const arquivo = chave(p.id.value)
			p.liberarFormulario(arquivo, correspondente)
			expect(p.marcos.formulario).toMatchObject({ chave: arquivo, por: correspondente })
		})

		it('é recusado antes do aceite do cliente: a ordem entre o marco 1 e o 2 é regra', () => {
			const p = ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
			p.registrarAnaliseDeCredito('APROVADO_30' as never, null, id())
			p.registrarSimulacao()
			expect(p.etapa).toBe(E.SIMULACAO)
			expect(() => p.liberarFormulario(chave(p.id.value), id())).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
			// E passa a ser aceito depois do marco 1, no mesmo processo.
			p.registrarAceite(id())
			expect(() => p.liberarFormulario(chave(p.id.value), id())).not.toThrow()
		})

		it('pode ser refeito até o assinado chegar, e aí o arquivo trocado vale', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			const novo = chave(p.id.value)
			p.liberarFormulario(novo, id())
			expect(p.marcos.formulario?.chave).toBe(novo)
		})

		it('não troca o formulário depois de o assinado ser recebido', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			p.registrarAssinadoRecebido(id())
			expect(() => p.liberarFormulario(chave(p.id.value), id())).toThrow('MARCO_JA_REGISTRADO')
		})

		it('recusa a chave de outro processo: o arquivo do cliente A nunca vira o do B', () => {
			const p = aguardandoAssinatura()
			expect(() => p.liberarFormulario(chave(id()), id())).toThrow('FORMULARIO_INVALIDO')
		})
	})

	describe('marco 3: a entrevista da renda informal', () => {
		it('é recusada em processo de renda formal', () => {
			const p = aguardandoAssinatura()
			expect(() => p.registrarEntrevista(id(), false)).toThrow('ENTREVISTA_SO_RENDA_INFORMAL')
			expect(p.marcos.entrevista).toBeNull()
		})

		it('é registrada na renda informal, com data e autor, uma vez só', () => {
			const p = aguardandoAssinatura()
			const corretor = id()
			p.registrarEntrevista(corretor, true)
			expect(p.marcos.entrevista?.por).toBe(corretor)
			expect(() => p.registrarEntrevista(id(), true)).toThrow('MARCO_JA_REGISTRADO')
		})

		it('só existe na etapa de assinatura', () => {
			const p = ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
			expect(() => p.registrarEntrevista(id(), true)).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
		})
	})

	describe('marco 4: o formulário assinado em mãos', () => {
		it('exige o formulário liberado: sem ele não há o que assinar', () => {
			const p = aguardandoAssinatura()
			expect(() => p.registrarAssinadoRecebido(id())).toThrow('FORMULARIO_NAO_LIBERADO')
		})

		it('é só registro: data e quem, uma vez só', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			const correspondente = id()
			p.registrarAssinadoRecebido(correspondente)
			expect(p.marcos.assinadoRecebido?.por).toBe(correspondente)
			expect(() => p.registrarAssinadoRecebido(id())).toThrow('MARCO_JA_REGISTRADO')
		})

		/**
		 * Task 88 (reunião de 08/10): o corretor registra o mesmo marco subindo o PDF assinado. Quem registra
		 * primeiro fecha o marco; o arquivo fica junto dele, para o correspondente baixar e mandar ao banco.
		 */
		it('guarda o PDF assinado junto do marco, quando vem com arquivo', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			const corretor = id()
			const assinado = chave(p.id.value)
			p.registrarAssinadoRecebido(corretor, assinado)
			expect(p.marcos.assinadoRecebido).toMatchObject({ por: corretor, chave: assinado })
		})

		it('sem arquivo, o marco fica sem chave, como sempre foi', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			p.registrarAssinadoRecebido(id())
			expect(p.marcos.assinadoRecebido?.chave ?? null).toBeNull()
		})

		it('recusa o PDF de outro processo e o próprio formulário em branco como assinado', () => {
			const p = aguardandoAssinatura()
			const emBranco = chave(p.id.value)
			p.liberarFormulario(emBranco, id())
			expect(() => p.registrarAssinadoRecebido(id(), chave(id()))).toThrow('FORMULARIO_INVALIDO')
			expect(() => p.registrarAssinadoRecebido(id(), emBranco)).toThrow('FORMULARIO_INVALIDO')
			expect(p.marcos.assinadoRecebido).toBeNull()
		})

		it('o segundo a registrar, com ou sem arquivo, é recusado: o marco é um só', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			p.registrarAssinadoRecebido(id())
			expect(() => p.registrarAssinadoRecebido(id(), chave(p.id.value))).toThrow('MARCO_JA_REGISTRADO')
		})
	})

	describe('o assinado destrava o envio à Caixa', () => {
		const enviar = (p: ProcessoCaixa) => p.registrarEnvio('PROTOCOLO-1', new Date(), Banco.CAIXA)

		it('recusa o envio sem o assinado recebido', () => {
			const p = aguardandoAssinatura()
			expect(() => enviar(p)).toThrow('ASSINADO_NAO_RECEBIDO')
			expect(p.etapa).toBe(E.AGUARDANDO_ASSINATURA)
		})

		it('recusa o envio com o formulário liberado mas ainda sem o assinado', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			expect(() => enviar(p)).toThrow('ASSINADO_NAO_RECEBIDO')
		})

		it('aceita o envio com o assinado recebido', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			p.registrarAssinadoRecebido(id())
			enviar(p)
			expect(p.etapa).toBe(E.DOCUMENTACAO_ENVIADA)
		})

		it('não trava o processo que chegou a esta etapa antes da task (sem aceite gravado)', () => {
			const p = ProcessoCaixa.restore({
				...aguardandoAssinatura().toProps(),
				aceite: null,
				formulario: null,
				entrevista: null,
				assinadoRecebido: null,
			})
			expect(() => enviar(p)).not.toThrow()
		})
	})

	/**
	 * A volta à simulação (decisão 1 de 29/09): o banco mudou as condições depois do aceite. Desde a task 87
	 * (reunião de 08/10) ela é o "Refazer simulação", com motivo, e não mais uma simulação nova cadastrada
	 * direto nesta etapa.
	 */
	describe('o "Refazer simulação" (task 87)', () => {
		it('volta de AGUARDANDO_ASSINATURA e zera o aceite e os marcos que dependiam dele', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			p.registrarEntrevista(id(), true)
			p.refazerSimulacao()
			expect(p.etapa).toBe(E.SIMULACAO)
			expect(p.marcos).toEqual({ aceite: null, formulario: null, entrevista: null, assinadoRecebido: null })
		})

		it('exige novo aceite para voltar a assinar, e a simulação nova entra de novo', () => {
			const p = aguardandoAssinatura()
			p.refazerSimulacao()
			expect(() => p.liberarFormulario(chave(p.id.value), id())).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
			expect(p.aceitaSimulacao).toBe(true)
			p.registrarSimulacao()
			p.registrarAceite(id())
			expect(p.etapa).toBe(E.AGUARDANDO_ASSINATURA)
		})

		it('depois do aceite, a simulação nova direto é recusada: a volta é só pelo Refazer', () => {
			const p = aguardandoAssinatura()
			expect(p.aceitaSimulacao).toBe(false)
			expect(() => p.registrarSimulacao()).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
			expect(p.etapa).toBe(E.AGUARDANDO_ASSINATURA)
			expect(p.marcos.aceite).not.toBeNull()
		})

		it('não volta depois do envio ao banco', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			p.registrarAssinadoRecebido(id())
			p.registrarEnvio('PROTOCOLO-2', new Date(), Banco.CAIXA)
			expect(() => p.refazerSimulacao()).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
			expect(p.etapa).toBe(E.DOCUMENTACAO_ENVIADA)
		})

		it('antes do aceite não há o que refazer: a simulação nova entra direto', () => {
			const p = ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() })
			p.registrarAnaliseDeCredito('APROVADO_30' as never, null, id())
			expect(() => p.refazerSimulacao()).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
			p.registrarSimulacao()
			expect(() => p.refazerSimulacao()).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
		})
	})

	describe('o que o banco lê de volta', () => {
		it('recusa marco registrado numa etapa anterior à assinatura', () => {
			const base = ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: id() }).toProps()
			expect(() => ProcessoCaixa.restore({ ...base, aceite: { em: new Date(), por: id() } })).toThrow(
				'PROCESSO_CORROMPIDO',
			)
		})

		it('recusa o assinado sem o formulário', () => {
			const props = aguardandoAssinatura().toProps()
			expect(() =>
				ProcessoCaixa.restore({ ...props, assinadoRecebido: { em: new Date(), por: id() } }),
			).toThrow('PROCESSO_CORROMPIDO')
		})

		it('recusa o PDF assinado de outro processo, ou sem o marco', () => {
			const p = aguardandoAssinatura()
			p.liberarFormulario(chave(p.id.value), id())
			p.registrarAssinadoRecebido(id(), chave(p.id.value))
			const props = p.toProps()
			const assinado = props.assinadoRecebido!
			expect(() =>
				ProcessoCaixa.restore({ ...props, assinadoRecebido: { ...assinado, chave: chave(id()) } }),
			).toThrow('PROCESSO_CORROMPIDO')
			expect(() => ProcessoCaixa.restore(props)).not.toThrow()
		})

		it('o processo sem marcos de antes da task continua legível', () => {
			const {
				aceite: _a,
				formulario: _f,
				entrevista: _e,
				assinadoRecebido: _s,
				...antigo
			} = aguardandoAssinatura().toProps()
			expect(() => ProcessoCaixa.restore(antigo as never)).not.toThrow()
		})
	})
})
