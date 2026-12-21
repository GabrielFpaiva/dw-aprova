import { describe, expect, it } from 'bun:test'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { BaseError } from '@shared/types/BaseError'
import { EtapaProcesso as E, ResultadoAnaliseCredito, TipoRetorno } from '../enums'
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
		expect(() => relido(p)).not.toThrow()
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
		})
		expect(destinosDoForcar(E.INCONFORME).avancar).toEqual([E.CONFORME])
		expect(destinosDoForcar(E.INCONFORME).voltar).toContain(E.EM_ANALISE)
		expect(destinosDoForcar(E.CONFORME)).toEqual({ avancar: [], voltar: [] })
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
