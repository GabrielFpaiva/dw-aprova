'use client'

import { useState } from 'react'
import { CANAL_DO_PEDIDO, TIPO_DO_PEDIDO, type TipoDoPedido } from '@/components/hub/dono/rotulosDoPedido'
import { decidirSolicitacao } from '@/lib/hub/acoes'
import { useLeitura } from '@/lib/hub/api'
import { mensagemDoErroDaLiberacao, prazoDoPedido, subtituloDaVisaoGeral } from '@/lib/hub/dono'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { tempoDesde } from '@/lib/hub/formatar'
import { useAcao } from '@/lib/hub/useAcao'
import { EstadoDaTela } from '../../EstadoDaTela'
import { NAVBAR_DO_DONO } from '../navbar'
import { VisaoGeralDono } from '../VisaoGeral'

/** O que `GET /hub/dono/visao-geral` devolve (VisaoGeralDonoOutputSchema, na API). */
interface VisaoGeralLida {
	equipe: { corretoresAtivos: number; correspondentesAtivos: number; convitesPendentes: number }
	liberacoes: {
		id: string
		negociacaoId: string
		cliente: string
		solicitante: string
		motivo: string
		criadaEm: Date
	}[]
	desistencias: { negociacaoId: string; cliente: string; corretor: string; motivo: string; avisadaEm: Date }[]
	pedidosDoTitular: {
		id: string
		titular: string | null
		ehLead: boolean
		tipo: TipoDoPedido
		canal: keyof typeof CANAL_DO_PEDIDO
		diasRestantes: number | null
		pausado: boolean
	}[]
}

/**
 * D01 ligada à API. A tela continua sem saber de onde o dado vem — ver `VisaoGeral.tsx`. Liberar e
 * recusar o acesso ao documento vão para `/solicitacoes/:id/aprovar|recusar`, como a A01 antiga.
 */
export function VisaoGeralDonoConectada({ iniciais }: { iniciais: string }) {
	const leitura = useLeitura<VisaoGeralLida>('/hub/dono/visao-geral')
	const [erro, setErro] = useState<string | undefined>()
	/** Autorizar duas vezes mandava duas aprovações (varredura de 28/09): uma decisão por vez. */
	const andamento = useAcao(mensagemDoErroDaLiberacao)
	const navbar = { ...NAVBAR_DO_DONO, ativa: 'visao-geral' as const, iniciais }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A01}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { equipe, liberacoes, desistencias, pedidosDoTitular } = leitura.dados
	const agora = new Date()

	async function decidirLiberacao(id: string, decisao: 'aprovar' | 'recusar') {
		setErro(undefined)
		await andamento.executar(`${id}:${decisao}`, async () => {
			if (await decidirSolicitacao(id, decisao)) await leitura.recarregar()
		})
	}

	return (
		<VisaoGeralDono
			iniciais={iniciais}
			subtitulo={subtituloDaVisaoGeral(liberacoes.length + desistencias.length + pedidosDoTitular.length)}
			equipe={{
				corretores: {
					valor: equipe.corretoresAtivos,
					detalhe:
						equipe.corretoresAtivos === 0 ? 'convide um corretor em Equipe' : 'com carteira de clientes',
				},
				correspondentes: {
					valor: equipe.correspondentesAtivos,
					detalhe:
						equipe.correspondentesAtivos === 0
							? 'convide um correspondente em Equipe'
							: 'atendendo processos de financiamento',
				},
				convites: {
					valor: equipe.convitesPendentes,
					detalhe: equipe.convitesPendentes === 0 ? 'nenhum esperando' : 'esperando o primeiro acesso',
				},
			}}
			liberacoes={liberacoes.map(l => ({
				id: l.id,
				titulo: l.cliente,
				detalhe: `Pedido por ${l.solicitante} · ${l.motivo}`,
				quando: tempoDesde(l.criadaEm, agora),
			}))}
			aoDecidirLiberacao={decidirLiberacao}
			erro={erro ?? andamento.erro}
			decidindo={andamento.ocupada}
			desistencias={desistencias.map(d => ({
				id: d.negociacaoId,
				href: `/dwhub/negociacoes/${d.negociacaoId}`,
				titulo: d.cliente,
				detalhe: `Corretor ${d.corretor} · ${d.motivo}`,
				quando: tempoDesde(d.avisadaEm, agora),
			}))}
			pedidosDoTitular={pedidosDoTitular.map(p => {
				const { prazo, tomDoPrazo } = prazoDoPedido(p)
				return {
					id: p.id,
					href: `/dwhub/pedidos-do-titular/${p.id}`,
					titulo: `${p.titular ?? 'Titular sem nome'}${p.ehLead ? ' · lead' : ''}`,
					detalhe: `${TIPO_DO_PEDIDO[p.tipo]} · ${CANAL_DO_PEDIDO[p.canal]}`,
					quando: prazo,
					urgente: tomDoPrazo === 'urgente',
				}
			})}
		/>
	)
}
