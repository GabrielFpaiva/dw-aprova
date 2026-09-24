'use client'

import { CircleArrowRight } from 'lucide-react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { diaMes, dinheiro, iniciais as iniciaisDe, tempoDesde } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { ETAPA_BANCARIA, type EtapaBancaria, SITUACAO_NEGOCIACAO } from '../../etapas'
import type { PassoLinhaDoTempo } from '../../LinhaDoTempo'
import type { AbaDaNegociacao } from '../Negociacao'
import { NegociacaoDoCorretor } from '../Negociacao'
import { NAVBAR_DO_CORRETOR } from './navbar'

type Passo = { passo: string; estado: 'feito' | 'atual' | 'futuro'; em: Date | null; detalhe: string | null }

/** O que `GET /hub/corretor/negociacoes/:id` devolve (NegociacaoDoCorretorOutputSchema, na API). */
interface NegociacaoLida {
	negociacao: {
		id: string
		clienteId: string
		cliente: string
		unidade: string
		valor: string
		situacao: keyof typeof SITUACAO_NEGOCIACAO
		iniciadaEm: Date
	}
	jornada: Passo[]
	solicitacao: { tipo: 'TROCA_DE_UNIDADE' | 'CANCELAMENTO' } | null
	unidade: { empreendimento: string; bloco: string; numero: string }
	financiamento: {
		correspondente: string | null
		etapa: EtapaBancaria
		parcelaEstimada: string | null
		entrada: string | null
		atualizadoEm: Date
	} | null
	pendencia: { documentoId: string; criadaPor: string | null; criadaEm: Date; texto: string } | null
}

/** Os títulos que o pen dá a cada passo da jornada. */
const TITULO: Record<string, string> = {
	INTERESSE_RECEBIDO: 'Interesse recebido',
	CONTATO_REALIZADO: 'Contato realizado',
	VISITA_AGENDADA: 'Visita agendada',
	UNIDADE_ESCOLHIDA: 'Cliente escolheu a unidade',
	NEGOCIACAO_INICIADA: 'Negociação iniciada',
	FINANCIAMENTO: 'Financiamento em andamento',
	CONTRATO_ASSINADO: 'Contrato assinado',
	IMOVEL_ENTREGUE: 'Imóvel entregue',
}

/** B08 ligada à API. */
export function NegociacaoDoCorretorConectada({ iniciais, id }: { iniciais: string; id: string }) {
	const [aba, setAba] = useState<AbaDaNegociacao>('JORNADA')
	const leitura = useLeitura<NegociacaoLida>(`/hub/corretor/negociacoes/${id}`)
	const navbar = {
		ativa: 'negociacoes' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Atualizar etapa', icone: CircleArrowRight },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { negociacao, jornada, financiamento, pendencia } = leitura.dados
	const agora = new Date()
	const situacao = SITUACAO_NEGOCIACAO[negociacao.situacao]

	const passos: PassoLinhaDoTempo[] = jornada.map(p => ({
		titulo: TITULO[p.passo] ?? p.passo,
		detalhe: [p.em ? diaMes(p.em) : null, p.detalhe].filter(Boolean).join(' · ') || '—',
		estado: p.estado,
	}))

	return (
		<NegociacaoDoCorretor
			iniciais={iniciais}
			cliente={{ iniciais: iniciaisDe(negociacao.cliente), nome: negociacao.cliente }}
			etapa={situacao}
			dados={`${negociacao.unidade}  ·  ${dinheiro(negociacao.valor)}  ·  negociação iniciada em ${diaMes(negociacao.iniciadaEm)}`}
			abaAtiva={aba}
			// As contagens das abas ainda não vêm da API: as abas estão fora desta fatia.
			contagem={{ documentos: 0, visitas: 0 }}
			passos={passos}
			// "Trocar" o correspondente some para o corretor: redistribuir é do administrador.
			financiamento={
				financiamento
					? [
							{ rotulo: 'Correspondente', valor: financiamento.correspondente ?? '—' },
							{ rotulo: 'Situação', valor: ETAPA_BANCARIA[financiamento.etapa].rotulo },
							{
								rotulo: 'Parcela estimada',
								valor: financiamento.parcelaEstimada ? dinheiro(financiamento.parcelaEstimada) : '—',
							},
							{
								rotulo: 'Entrada',
								valor: financiamento.entrada ? dinheiro(financiamento.entrada) : '—',
							},
							{
								rotulo: 'Última atualização',
								valor: `${diaMes(financiamento.atualizadoEm)} · ${tempoDesde(financiamento.atualizadoEm, agora)}`,
							},
						]
					: null
			}
			pendencia={
				pendencia
					? {
							subtitulo: `Criada por ${pendencia.criadaPor ?? 'o correspondente'} ${tempoDesde(pendencia.criadaEm, agora)}`,
							texto: pendencia.texto,
						}
					: null
			}
			/**
			 * Desligado sempre, por ora. Troca e cancelamento não são mais pedido ao admin: são diretos,
			 * por `TrocarUnidade` (`POST /negociacoes/:id/troca-de-unidade`) e `CancelarNegociacao`
			 * (`POST /negociacoes/:id/cancelamento`), e `AbrirSolicitacao` só abre liberação de acesso.
			 * Os dois exigem motivo (e a troca, a unidade nova), e o pen não desenhou esse diálogo em
			 * nenhuma das treze telas do corretor — lacuna 8 da spec. Com pedido antigo de troca ou
			 * cancelamento ainda pendente, o domínio recusa a ação direta de qualquer forma.
			 */
			podePedir={false}
			aoTrocarAba={setAba}
			aoAnexar={() => {
				window.location.href = `/dwhub/clientes/${negociacao.clienteId}/documentos`
			}}
		/>
	)
}
