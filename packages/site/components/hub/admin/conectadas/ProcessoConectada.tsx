'use client'

import { Landmark } from 'lucide-react'
import { useLeitura } from '@/lib/hub/api'
import { diaMes, dinheiro, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { ETAPA_BANCARIA, type EtapaBancaria } from '../../etapas'
import type { SituacaoDocumentoLista } from '../../ListaDocumentos'
import { ProcessoCaixa } from '../ProcessoCaixa'
import { NOME_DO_DOCUMENTO } from './documentos'

type EtapaDaLinha = Exclude<EtapaBancaria, 'RECUSADO' | 'DESISTENCIA' | 'AGUARDANDO_TROCA'>

/** O que `GET /hub/admin/financiamentos/:id` devolve (DetalheDoProcessoOutputSchema, na API). */
interface DetalheLido {
	processo: {
		id: string
		protocolo: string | null
		cliente: string
		unidade: string
		correspondente: string | null
		enviadoEm: Date | null
		etapa: EtapaBancaria
		naEtapaDesdeEm: Date
	}
	etapas: { etapa: EtapaDaLinha; estado: 'feito' | 'atual' | 'futuro'; em: Date | null }[]
	simulacao: {
		registradaEm: Date
		registradaPor: string
		valorUnidade: string
		rendaConsiderada: string
		entrada: string
		subsidio: string
		fgts: string
		valorFinanciado: string
		prazoMeses: number
		parcelaEstimada: string
	} | null
	documentos: { tipo: string; situacao: SituacaoDocumentoLista }[]
}

const TITULO_DA_ETAPA: Record<EtapaDaLinha, string> = {
	DOCUMENTOS_RECEBIDOS: 'Documentos recebidos',
	SIMULACAO: 'Simulação Caixa',
	DOCUMENTACAO_ENVIADA: 'Documentação enviada',
	EM_ANALISE: 'Em análise',
	PENDENCIA: 'Pendência',
	APROVADO: 'Aprovado',
	CONTRATO_EMITIDO: 'Contrato emitido',
	CONTRATO_ASSINADO: 'Contrato assinado',
}

const DIA = 24 * 60 * 60 * 1000

/**
 * A08 ligada à API. "Trocar correspondente", "Criar pendência" e "Registrar retorno" pedem
 * dados que o pen não desenha onde informar (destino, tipo e descrição do retorno): ficam sem ação.
 */
export function ProcessoConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useLeitura<DetalheLido>(`/hub/admin/financiamentos/${id}`)
	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		acao: { rotulo: 'Registrar retorno', icone: Landmark },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { processo: p, etapas, simulacao: sim, documentos } = leitura.dados
	const agora = new Date()
	const diasNaEtapa = Math.floor((agora.getTime() - p.naEtapaDesdeEm.getTime()) / DIA)
	const complemento: Partial<Record<EtapaDaLinha, string | null>> = {
		DOCUMENTOS_RECEBIDOS: `${documentos.length} ${documentos.length === 1 ? 'documento' : 'documentos'} do cliente`,
		SIMULACAO: sim ? `parcela estimada de ${dinheiro(sim.parcelaEstimada)}` : null,
		DOCUMENTACAO_ENVIADA: p.protocolo ? `protocolo ${p.protocolo}` : null,
		EM_ANALISE:
			p.etapa === 'EM_ANALISE' ? `sem retorno há ${diasNaEtapa} ${diasNaEtapa === 1 ? 'dia' : 'dias'}` : null,
	}
	const aprovados = documentos.filter(d => d.situacao === 'APROVADO').length
	const etapaAtual = ETAPA_BANCARIA[p.etapa]

	return (
		<ProcessoCaixa
			iniciaisUsuario={iniciais}
			processo={{
				titulo: `Processo ${p.protocolo ?? 'sem protocolo'} · ${p.cliente}`,
				iniciais: iniciaisDe(p.cliente),
				dados: [
					p.unidade,
					p.correspondente ? `correspondente ${p.correspondente}` : null,
					p.enviadoEm ? `enviado à Caixa em ${diaMes(p.enviadoEm)}` : null,
				]
					.filter(Boolean)
					.join('  ·  '),
				situacao: {
					rotulo: `${etapaAtual.rotulo} há ${diasNaEtapa} ${diasNaEtapa === 1 ? 'dia' : 'dias'}`,
					tom: etapaAtual.tom,
				},
			}}
			etapas={etapas.map(e => ({
				titulo: TITULO_DA_ETAPA[e.etapa],
				detalhe:
					[e.em ? diaMes(e.em) : null, e.estado === 'futuro' ? null : complemento[e.etapa]]
						.filter(Boolean)
						.join(' · ') || '—',
				estado: e.estado,
			}))}
			simulacao={
				sim
					? {
							cadastro: `Cadastrada em ${diaMes(sim.registradaEm)} por ${sim.registradaPor}`,
							valores: [
								{ rotulo: 'Valor da unidade', valor: dinheiro(sim.valorUnidade) },
								{ rotulo: 'Renda considerada', valor: dinheiro(sim.rendaConsiderada) },
								{ rotulo: 'Entrada', valor: dinheiro(sim.entrada) },
								{ rotulo: 'Subsídio', valor: dinheiro(sim.subsidio) },
								{ rotulo: 'FGTS', valor: dinheiro(sim.fgts) },
								{ rotulo: 'Valor financiado', valor: dinheiro(sim.valorFinanciado) },
								{ rotulo: 'Prazo', valor: `${sim.prazoMeses} meses` },
								{ rotulo: 'Parcela estimada', valor: dinheiro(sim.parcelaEstimada) },
							],
						}
					: null
			}
			documentos={{
				resumo: `${aprovados} de ${documentos.length} aprovados`,
				itens: documentos.map(d => ({
					id: d.tipo,
					nome: NOME_DO_DOCUMENTO[d.tipo] ?? d.tipo,
					situacao: d.situacao,
				})),
			}}
		/>
	)
}
