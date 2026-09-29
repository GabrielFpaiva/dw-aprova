'use client'

import { useLeitura } from '@/lib/hub/api'
import { dinheiro } from '@/lib/hub/formatar'
import type { EtapaBancaria } from '../../etapas'
import type { SituacaoDocumentoLista } from '../../ListaDocumentos'
import type { AcaoDoProcesso, TipoRetorno } from '../Processo'

type EtapaDaLinha = Exclude<EtapaBancaria, 'INCONFORME' | 'CANCELADO' | 'AGUARDANDO_TROCA'>

/**
 * O que `GET /hub/correspondente/processos/:id` devolve (ProcessoDoCorrespondenteOutputSchema, na
 * API). Uma leitura só serve a C02, a C04 e a C05: as três são o mesmo processo.
 */
export interface ProcessoLido {
	processo: {
		id: string
		cliente: string
		protocolo: string | null
		etapa: EtapaBancaria
		naEtapaDesdeEm: Date
		unidade: string
		corretor: string
	}
	contagem: { documentos: number; simulacoes: number; retornos: number }
	etapas: { etapa: EtapaDaLinha; estado: 'feito' | 'atual' | 'futuro'; em: Date | null }[]
	complemento: {
		documentos: { quantidade: number; ultimoAnexadoPor: string | null }
		simulacao: { parcelaEstimada: string } | null
		envio: { protocolo: string | null; enviadoEm: Date | null }
		analise: { desdeEm: Date | null; ultimoRetornoEm: Date | null }
	}
	acoes: AcaoDoProcesso[]
	/** O limite de arquivo da G05, em MB: a C04 escreve "PDF · até N MB". */
	limiteDeArquivoMb: number
	simulacoes: {
		id: string
		registradaEm: Date
		registradaPor: string
		valorUnidade: string
		rendaConsiderada: string
		entrada: string
		subsidio: string
		valorFinanciado: string
		prazoMeses: number
		parcelaEstimada: string
		vigente: boolean
	}[]
	retornos: {
		id: string
		tipo: TipoRetorno
		abrePendencia: boolean
		descricao: string
		recebidoEm: Date
		resolvidoEm: Date | null
	}[]
	documentos: { id: string; tipo: string; situacao: SituacaoDocumentoLista; enviadoEm: Date }[]
}

/** A chave da leitura: quem escreve no processo e volta para a C02 relê por ela antes de ir. */
export function caminhoDoProcesso(id: string): string {
	return `/hub/correspondente/processos/${id}`
}

export function useProcessoDoCorrespondente(id: string) {
	return useLeitura<ProcessoLido>(caminhoDoProcesso(id))
}

/** "Parcela R$ 1.847 · prazo 360 meses" — a linha de uma simulação na C02 e na C04. */
export function resumoDaSimulacao(s: ProcessoLido['simulacoes'][number]): string {
	return `Parcela ${dinheiro(s.parcelaEstimada)} · prazo ${s.prazoMeses} meses`
}

/**
 * A linha de dados do cabeçalho da C02: a unidade e quem cuida do cliente, porque o contato com ele
 * é sempre pelo corretor. Sem artigo nem pronome, para não fixar o gênero de quem atende.
 */
export function dadosDoProcesso(p: Pick<ProcessoLido['processo'], 'unidade' | 'corretor'>): string {
	return `${p.unidade}  ·  quem cuida do cliente é ${p.corretor}`
}
