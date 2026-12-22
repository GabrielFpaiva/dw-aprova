import { describe, expect, it } from 'bun:test'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { BaseError } from '@shared/types/BaseError'
import { Banco, EtapaProcesso as E, ResultadoAnaliseCredito, TipoRetorno } from '../enums'
import { chaveDoFormulario, destinosDoForcar, ProcessoCaixa } from './ProcessoCaixa'

const id = () => crypto.randomUUID()
const GERENTE = id()
const CORRESPONDENTE = id()
const CORRETOR = id()

const codigo = (fn: () => unknown): string => {
	try {
		fn()
	} catch (erro) {
		if (erro instanceof BaseError) return erro.code
		throw erro
	}
	throw new Error('não lançou')
}

/** O processo pelo caminho de sempre até a etapa pedida. */
function processoEm(etapa: E): ProcessoCaixa {
	const p = ProcessoCaixa.criar({ negociacaoId: id(), abertoPor: CORRESPONDENTE })
	if (etapa === E.DOCUMENTOS_RECEBIDOS) return p
	p.registrarAnaliseDeCredito(ResultadoAnaliseCredito.APROVADO_30, null, CORRESPONDENTE)
	if (etapa === E.ANALISE_CREDITO) return p
	p.registrarSimulacao()
	if (etapa === E.SIMULACAO) return p
	p.registrarAceite(CORRETOR)
	p.liberarFormulario(chaveDoFormulario(p.id.value, id()), CORRESPONDENTE)
	p.registrarAssinadoRecebido(CORRESPONDENTE)
	if (etapa === E.AGUARDANDO_ASSINATURA) return p
	p.registrarEnvio('2026-0841', new Date('2026-12-01T12:00:00Z'), 'CAIXA' as never)
	if (etapa === E.DOCUMENTACAO_ENVIADA) return p
	p.avancar(E.EM_ANALISE)
	if (etapa === E.EM_ANALISE) return p
	p.registrarRetorno(TipoRetorno.INCONFORMIDADE, [])
	return p
}

/** O processo relido do jeito que o banco o devolve: o `restore` confere o mesmo dos `CHECK`s. */
const relido = (p: ProcessoCaixa) => ProcessoCaixa.restore(p.toProps())

describe('ProcessoCaixa.forcarEtapa · o "Avançar para…" da gerente (21/12)', () => {
	it('avança pulando etapas: a análise com o resultado informado e o aceite com a hora e o id dela', () => {
		const p = processoEm(E.DOCUMENTOS_RECEBIDOS)
		const r = p.forcarEtapa(E.DOCUMENTACAO_ENVIADA, GERENTE, {
			resultadoDoCredito: ResultadoAnaliseCredito.APROVADO_25,
			protocolo: ' CX-77 ',
		})

		expect(r).toEqual({
			de: E.DOCUMENTOS_RECEBIDOS,
			para: E.DOCUMENTACAO_ENVIADA,
			direcao: 'AVANCAR',
			puladas: [E.ANALISE_CREDITO, E.SIMULACAO, E.AGUARDANDO_ASSINATURA],
			desfeitos: [],
		})
		expect(p.etapa).toBe(E.DOCUMENTACAO_ENVIADA)
		expect(p.credito?.resultado).toBe(ResultadoAnaliseCredito.APROVADO_25)
		expect(p.credito?.por).toBe(GERENTE)
		expect(p.marcos.aceite?.por).toBe(GERENTE)
		// o formulário, a entrevista e o assinado pedem arquivo ou renda informal: ficam nulos
		expect(p.marcos.formulario).toBeNull()
		expect(p.marcos.assinadoRecebido).toBeNull()
		// o envio feito por fora (revisões da #441): a data de agora, o protocolo que ela deu, e a Caixa
		const props = p.toProps()
		expect([props.protocolo, props.banco]).toEqual(['CX-77', Banco.CAIXA])
		expect(props.enviadoEm).toEqual(props.atualizadoEm)
		expect(() => relido(p)).not.toThrow()
	})

	/**
	 * Revisão da #441, item 5 (decisão do Gabriel, 22/12): o envio forçado ficava sem nada e não havia como completar.
	 * Chegar ao envio ou além sem envio registrado grava a data de agora sem perguntar nada; o protocolo é opcional e se
	 * completa depois; o banco não se pede, e é a Caixa (segunda revisão da #441: sem ele, a resposta de "com quem
	 * compartilhamos" da LGPD não o nomeava).
	 */
	it('chegar ao envio ou além sem envio registrado grava a data de agora, sem pedir nada', () => {
		for (const para of [E.DOCUMENTACAO_ENVIADA, E.EM_ANALISE, E.CONFORME]) {
			const p = processoEm(E.SIMULACAO)
			const antes = Date.now()
			p.forcarEtapa(para, GERENTE)
			const props = p.toProps()
			expect(props.enviadoEm?.getTime()).toBeGreaterThanOrEqual(antes)
			expect([props.protocolo, props.banco]).toEqual([null, Banco.CAIXA])
			expect(p.faltaProtocolo).toBe(true)
			expect(() => relido(p)).not.toThrow()
		}
		// o protocolo em branco não passa; antes do envio, nada se grava
		expect(
			codigo(() => processoEm(E.SIMULACAO).forcarEtapa(E.EM_ANALISE, GERENTE, { protocolo: '   ' })),
		).toBe('PROTOCOLO_INVALIDO')
		const antesDoEnvio = processoEm(E.SIMULACAO)
		antesDoEnvio.forcarEtapa(E.AGUARDANDO_ASSINATURA, GERENTE, { protocolo: 'CX-1' })
		expect([antesDoEnvio.toProps().enviadoEm, antesDoEnvio.protocolo]).toEqual([null, null])
	})

	it('com o envio já registrado, o avanço não reescreve a data nem o protocolo', () => {
		const p = processoEm(E.DOCUMENTACAO_ENVIADA)
		const { enviadoEm, protocolo, banco } = p.toProps()
		p.forcarEtapa(E.EM_ANALISE, GERENTE, { protocolo: 'OUTRO' })
		expect([p.toProps().enviadoEm, p.protocolo, p.toProps().banco]).toEqual([enviadoEm, protocolo, banco])
	})

	it('o protocolo que faltou se completa depois, uma vez, e só com envio', () => {
		const p = processoEm(E.SIMULACAO)
		p.forcarEtapa(E.EM_ANALISE, GERENTE)
		p.registrarProtocolo('  CX-2026-9  ')
		expect(p.protocolo).toBe('CX-2026-9')
		expect(p.faltaProtocolo).toBe(false)
		expect(() => relido(p)).not.toThrow()
		expect(codigo(() => p.registrarProtocolo('CX-OUTRO'))).toBe('MARCO_JA_REGISTRADO')
		expect(codigo(() => processoEm(E.SIMULACAO).registrarProtocolo('CX-1'))).toBe('PROCESSO_SEM_ENVIO')
		const vazio = processoEm(E.SIMULACAO)
		vazio.forcarEtapa(E.EM_ANALISE, GERENTE)
		expect(codigo(() => vazio.registrarProtocolo('   '))).toBe('PROTOCOLO_INVALIDO')
	})

	/**
	 * Revisão da #441, item 4: sair de "Não está em conformidade" com correção aberta a escondia, e a conformidade seguia
	 * recusada. Com correção aberta, a etapa não muda por aqui, para nenhum lado.
	 */
	it('com correção aberta com o corretor, a etapa não muda para nenhum lado', () => {
		for (const para of [E.EM_ANALISE, E.SIMULACAO, E.CONFORME]) {
			const p = processoEm(E.INCONFORME)
			expect(codigo(() => p.forcarEtapa(para, GERENTE, { correcoesAbertas: [id()] }))).toBe(
				'CORRECAO_EM_ABERTO',
			)
			expect(p.etapa).toBe(E.INCONFORME)
		}
	})

	it('avança sem o resultado do crédito quando o destino passa da análise: o processo vive sem ela', () => {
		const p = processoEm(E.DOCUMENTOS_RECEBIDOS)
		p.forcarEtapa(E.SIMULACAO, GERENTE)
		expect(p.credito).toBeNull()
		expect(p.marcos.aceite).toBeNull()
		expect(() => relido(p)).not.toThrow()
	})

	it('chegar à análise de crédito sem análise gravada pede o resultado', () => {
		const p = processoEm(E.DOCUMENTOS_RECEBIDOS)
		expect(codigo(() => p.forcarEtapa(E.ANALISE_CREDITO, GERENTE))).toBe('CREDITO_OBRIGATORIO')
		expect(
			codigo(() =>
				p.forcarEtapa(E.ANALISE_CREDITO, GERENTE, { resultadoDoCredito: ResultadoAnaliseCredito.RECUSADO }),
			),
		).toBe('ANALISE_DE_CREDITO_INVALIDA')
		expect(p.etapa).toBe(E.DOCUMENTOS_RECEBIDOS)
	})

	it('a conformidade encerra o processo, e espera as correções do corretor', () => {
		const p = processoEm(E.INCONFORME)
		expect(codigo(() => p.forcarEtapa(E.CONFORME, GERENTE, { correcoesAbertas: [id()] }))).toBe(
			'CORRECAO_EM_ABERTO',
		)
		const r = p.forcarEtapa(E.CONFORME, GERENTE)
		expect(r.puladas).toEqual([])
		expect(p.etapa).toBe(E.CONFORME)
		expect(p.encerradoEm).not.toBeNull()
		expect(() => relido(p)).not.toThrow()
	})

	it('volta desfazendo os marcos e o envio das etapas que deixaram de valer, como os CHECKs pedem', () => {
		const p = processoEm(E.EM_ANALISE)
		const r = p.forcarEtapa(E.SIMULACAO, GERENTE)

		expect(r).toEqual({
			de: E.EM_ANALISE,
			para: E.SIMULACAO,
			direcao: 'VOLTAR',
			puladas: [E.AGUARDANDO_ASSINATURA, E.DOCUMENTACAO_ENVIADA],
			desfeitos: ['ACEITE', 'FORMULARIO', 'ASSINADO', 'ENVIO'],
		})
		expect(p.marcos).toEqual({ aceite: null, formulario: null, entrevista: null, assinadoRecebido: null })
		const props = p.toProps()
		expect([props.protocolo, props.enviadoEm, props.banco]).toEqual([null, null, null])
		// a análise de crédito fica
		expect(p.credito?.resultado).toBe(ResultadoAnaliseCredito.APROVADO_30)
		expect(() => relido(p)).not.toThrow()
	})

	it('voltar à assinatura mantém os marcos e desfaz só o envio', () => {
		const p = processoEm(E.DOCUMENTACAO_ENVIADA)
		const r = p.forcarEtapa(E.AGUARDANDO_ASSINATURA, GERENTE)
		expect(r.desfeitos).toEqual(['ENVIO'])
		expect(p.marcos.assinadoRecebido).not.toBeNull()
		expect(() => relido(p)).not.toThrow()
	})

	it('não volta aos documentos recebidos quando isso apagaria a análise de crédito registrada', () => {
		const p = processoEm(E.SIMULACAO)
		expect(codigo(() => p.forcarEtapa(E.DOCUMENTOS_RECEBIDOS, GERENTE))).toBe(
			'VOLTA_APAGARIA_ANALISE_DE_CREDITO',
		)
		expect(p.etapa).toBe(E.SIMULACAO)
	})

	it('volta aos documentos recebidos quando a análise nunca foi gravada (a gerente a pulou)', () => {
		const p = processoEm(E.DOCUMENTOS_RECEBIDOS)
		p.forcarEtapa(E.SIMULACAO, GERENTE)
		p.forcarEtapa(E.DOCUMENTOS_RECEBIDOS, GERENTE)
		expect(p.etapa).toBe(E.DOCUMENTOS_RECEBIDOS)
		expect(() => relido(p)).not.toThrow()
	})

	it('estado encerrado não sai, e não é destino; a etapa atual também não', () => {
		const conforme = processoEm(E.INCONFORME)
		conforme.registrarRetorno(TipoRetorno.CONFORMIDADE, [])
		expect(codigo(() => conforme.forcarEtapa(E.EM_ANALISE, GERENTE))).toBe('FORCAR_DE_ETAPA_ENCERRADA')
		const cancelado = processoEm(E.SIMULACAO)
		cancelado.cancelar()
		expect(codigo(() => cancelado.forcarEtapa(E.EM_ANALISE, GERENTE))).toBe('FORCAR_DE_ETAPA_ENCERRADA')
		const vivo = processoEm(E.SIMULACAO)
		expect(codigo(() => vivo.forcarEtapa(E.CANCELADO, GERENTE))).toBe('ETAPA_DE_DESTINO_INVALIDA')
		expect(codigo(() => vivo.forcarEtapa(E.INCONFORME, GERENTE))).toBe('ETAPA_DE_DESTINO_INVALIDA')
		expect(codigo(() => vivo.forcarEtapa(E.SIMULACAO, GERENTE))).toBe('ETAPA_DE_DESTINO_INVALIDA')
	})

	it('os destinos oferecidos: a linha à frente e atrás, nada no encerrado', () => {
		expect(destinosDoForcar(E.SIMULACAO)).toEqual({
			avancar: [E.AGUARDANDO_ASSINATURA, E.DOCUMENTACAO_ENVIADA, E.EM_ANALISE, E.CONFORME],
			voltar: [E.DOCUMENTOS_RECEBIDOS, E.ANALISE_CREDITO],
			pedemEnvio: [E.DOCUMENTACAO_ENVIADA, E.EM_ANALISE, E.CONFORME],
		})
		// com o envio registrado, nenhum destino o pede
		expect(destinosDoForcar(E.DOCUMENTACAO_ENVIADA, true).pedemEnvio).toEqual([])
		expect(destinosDoForcar(E.INCONFORME).avancar).toEqual([E.CONFORME])
		expect(destinosDoForcar(E.INCONFORME).voltar).toContain(E.EM_ANALISE)
		expect(destinosDoForcar(E.CONFORME)).toEqual({ avancar: [], voltar: [], pedemEnvio: [] })
	})
})

describe('Lead.forcarEtapa e Negociacao.voltarAoInicio (21/12)', () => {
	it('o lead anda entre as etapas do atendimento, nas duas direções', () => {
		const lead = Lead.create({ clienteId: id() })
		expect(lead.forcarEtapa(EstadoLead.EM_AVALIACAO)).toEqual({
			de: EstadoLead.NOVO,
			para: EstadoLead.EM_AVALIACAO,
			direcao: 'AVANCAR',
			puladas: [EstadoLead.CONTATO_PENDENTE, EstadoLead.CONTATO_REALIZADO],
		})
		expect(lead.forcarEtapa(EstadoLead.CONTATO_PENDENTE).direcao).toBe('VOLTAR')
		expect(lead.estado).toBe(EstadoLead.CONTATO_PENDENTE)
	})

	it('o lead não vai a recuperado nem a sem possibilidade, e não sai deles', () => {
		const lead = Lead.create({ clienteId: id() })
		expect(codigo(() => lead.forcarEtapa(EstadoLead.RECUPERADO))).toBe('ETAPA_DE_DESTINO_INVALIDA')
		lead.encerrarSemPossibilidade()
		expect(codigo(() => lead.forcarEtapa(EstadoLead.NOVO))).toBe('FORCAR_DE_ETAPA_ENCERRADA')
	})

	it('a negociação volta do financiamento ao início, e só de lá', () => {
		const n = Negociacao.criar({
			clienteId: id(),
			unidadeId: id(),
			interesseId: id(),
			corretorId: CORRETOR,
			correspondenteId: null,
		})
		expect(codigo(() => n.voltarAoInicio())).toBe('ETAPA_DE_DESTINO_INVALIDA')
		n.avancar(30)
		n.voltarAoInicio()
		expect(n.etapa).toBe(EtapaNegociacao.INICIADA)
	})
})
