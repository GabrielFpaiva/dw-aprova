'use client'

import { type CreditoLido, resumoDoCredito } from '@/lib/hub/analiseDeCredito'
import type { AnotacaoLida } from '@/lib/hub/anotacao'
import { useLeitura } from '@/lib/hub/api'
import type { FinanceiroLido } from '@/lib/hub/financeiro'
import type { DestinosDoForcar } from '@/lib/hub/forcarEtapa'
import { diaMes, diasNaEtapa, dinheiro } from '@/lib/hub/formatar'
import { type AssinaturaLida, complementoDaAssinatura } from '@/lib/hub/formulario'
import type { EtapaBancaria } from '../../etapas'
import type { SituacaoDocumentoLista } from '../../ListaDocumentos'
import type { AcaoDoProcesso, TipoRetorno } from '../Processo'

type EtapaDaLinha = Exclude<
	EtapaBancaria,
	'INCONFORME' | 'CANCELADO' | 'CREDITO_NAO_APROVADO' | 'AGUARDANDO_TROCA'
>

/**
 * O que `GET /hub/correspondente/processos/:id` devolve (ProcessoDoCorrespondenteOutputSchema, na
 * API). Uma leitura só serve a C02, a C04 e a C05: as três são o mesmo processo. O corretor lê a C04
 * por outra rota (`caminhoDaSimulacaoDoCorretor`, task 66).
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
		/** Task 92: a API de antes não os traz. */
		clienteWhatsapp?: string | null
		corretorWhatsapp?: string | null
	}
	contagem: { documentos: number; simulacoes: number; retornos: number }
	/** `porFora`: pulada pela gerente no "Avançar para…" (21/12); a API de antes não manda. */
	etapas: { etapa: EtapaDaLinha; estado: 'feito' | 'atual' | 'futuro'; em: Date | null; porFora?: boolean }[]
	complemento: {
		documentos: { quantidade: number; ultimoAnexadoPor: string | null }
		simulacao: { parcelaEstimada: string } | null
		/** `bancoNome` (task 33): para onde a documentação foi. A API de antes não manda. */
		envio: {
			protocolo: string | null
			enviadoEm: Date | null
			banco?: string | null
			bancoNome?: string | null
		}
		analise: { desdeEm: Date | null; ultimoRetornoEm: Date | null }
		/**
		 * A análise de crédito registrada (task 65); null antes dela e no processo de antes da task.
		 * Opcional: a API de antes da task não manda.
		 */
		credito?: CreditoLido | null
		/** Os marcos da etapa de assinatura (task 03). Opcional: a API de antes da task não manda. */
		assinatura?: AssinaturaLida
	}
	acoes: AcaoDoProcesso[]
	/** Só na leitura da gerente (21/12): os destinos do "Avançar para…" e do "Voltar para…". */
	forcar?: DestinosDoForcar
	/**
	 * Só na leitura da gerente (revisão da #441): o correspondente do processo, nulo quando não há, e os ativos para
	 * ela atribuir um. A API de antes não manda.
	 */
	correspondente?: { id: string; nome: string } | null
	correspondentes?: { id: string; nome: string }[]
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
	/** `nome`: o do documento personalizado (task 89); a API de antes não manda. */
	documentos: {
		id: string
		tipo: string
		situacao: SituacaoDocumentoLista
		enviadoEm: Date
		nome?: string | null
	}[]
	/** Os pedidos de documento personalizado ainda sem arquivo (task 89); a API de antes não manda. */
	pedidos?: {
		id: string
		nome: string
		descricao: string
		pedidoEm: Date
		pedidoPor: string | null
		/** Task 97: o correspondente pediu, e ninguém anexou nada; a API de antes não manda. */
		podeCancelar?: boolean
	}[]
	/** Se a C02 oferece "Pedir documento" (task 89): só com a negociação viva. */
	podePedirDocumento?: boolean
	/**
	 * A negociação do processo, se ela ainda recebe anotação e as anotações dela (task 67). Opcionais:
	 * a API de antes da task não manda, e sem eles a C02 não oferece o "Adicionar etapa".
	 */
	negociacaoId?: string
	podeAnotar?: boolean
	anotacoes?: AnotacaoLida[]
	/** O financeiro que este processo abriu na conformidade (task 68); a API de antes da task 69 não manda. */
	financeiro?: FinanceiroLido | null
}

/** A chave da leitura: quem escreve no processo e volta para a C02 relê por ela antes de ir. */
/**
 * As ações que a C02 mostra. O "Baixar formulário assinado" que já respondeu `ASSINADO_INEXISTENTE` sai:
 * a API o oferece pela chave gravada, e a releitura não sabe que o arquivo sumiu do storage (review da
 * #219). O resto é o que a API mandou.
 */
export function acoesNaTela(acoes: AcaoDoProcesso[], assinadoIndisponivel: boolean): AcaoDoProcesso[] {
	return assinadoIndisponivel ? acoes.filter(acao => acao !== 'BAIXAR_ASSINADO') : acoes
}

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

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/**
 * A linha de uma etapa na C02: a data na frente e o complemento depois. Em análise é a exceção (task 48):
 * o complemento já começa com "desde DD/MM", então a atual mostra só ele, como o pen, e a feita mostra só a
 * data, como toda etapa feita.
 */
export function detalheDaEtapa(
	e: Pick<ProcessoLido['etapas'][number], 'etapa' | 'estado' | 'em'>,
	complemento: string | undefined,
): string {
	const data = e.em ? diaMes(e.em) : null
	if (e.etapa === 'EM_ANALISE' && e.estado === 'atual') return complemento ?? data ?? '—'
	if (e.etapa === 'EM_ANALISE' && e.estado === 'feito') return data ?? '—'
	return [data, e.estado === 'futuro' ? null : complemento].filter(Boolean).join(' · ') || '—'
}

/**
 * O complemento de cada etapa alcançada, sem a data — a data vem da trilha, na frente. O "sem
 * resposta" só vale com o processo em análise: depois dela o banco já respondeu, e a conta crescia
 * para sempre na linha da etapa feita.
 */
export function complementosDasEtapas(
	l: Pick<ProcessoLido, 'processo' | 'complemento'>,
	agora: Date,
): Partial<Record<ProcessoLido['etapas'][number]['etapa'], string>> {
	const { documentos, simulacao, envio, analise, credito, assinatura } = l.complemento
	const semRetorno = analise.ultimoRetornoEm ?? analise.desdeEm
	return {
		DOCUMENTOS_RECEBIDOS: `${plural(documentos.quantidade, 'arquivo anexado', 'arquivos anexados')}${documentos.ultimoAnexadoPor ? ` por ${documentos.ultimoAnexadoPor}` : ''}`,
		// A data já vem na frente, pela linha: aqui, o resultado e quem registrou.
		ANALISE_CREDITO: credito ? [resumoDoCredito(credito, false), credito.por].join(' · ') : undefined,
		SIMULACAO: simulacao ? `parcela estimada de ${dinheiro(simulacao.parcelaEstimada)}` : undefined,
		AGUARDANDO_ASSINATURA: complementoDaAssinatura(assinatura),
		// "Banco do Brasil · protocolo CX-123" (task 33); nada de "Caixa" fixo
		// o envio feito por fora pela gerente pode vir sem protocolo nem banco (revisão da #441)
		DOCUMENTACAO_ENVIADA: envio.protocolo
			? [envio.bancoNome, `protocolo ${envio.protocolo}`].filter(Boolean).join(' · ')
			: envio.enviadoEm
				? [envio.bancoNome, 'sem protocolo'].filter(Boolean).join(' · ')
				: undefined,
		EM_ANALISE: analise.desdeEm
			? [
					`desde ${diaMes(analise.desdeEm)}`,
					l.processo.etapa === 'EM_ANALISE' && semRetorno
						? `sem resposta ${diasNaEtapa(semRetorno, agora)}`
						: null,
				]
					.filter(Boolean)
					.join(' · ')
			: undefined,
	}
}

/**
 * O corpo do "Atribuir correspondente" da C02 da gerente (revisão da #441): a redistribuição da lista, com o
 * correspondente que a tela via (`null`, "sem correspondente"). A API recusa com `CORRESPONDENTE_MUDOU` se outra pessoa
 * já atribuiu (segunda revisão da #441): sem ele, a segunda atribuição da mesma tela trocava a primeira.
 */
export function corpoDaAtribuicao(negociacaoId: string, destinoId: string) {
	return { processoIds: [negociacaoId], destinoId, correspondenteEsperadoId: null }
}
