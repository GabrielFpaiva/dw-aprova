'use client'

import { Plus } from 'lucide-react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mesPorExtenso, tempoDesde } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { VisaoGeralAdmin } from '../VisaoGeral'

/** O que `GET /hub/admin/visao-geral` devolve (VisaoGeralAdminOutputSchema, na API). */
interface VisaoGeralLida {
	negociacoesAtivas: { total: number; iniciadasNaSemana: number }
	vendas: { noMes: number; noMesAnterior: number }
	decisoes: {
		id: string
		tipo: 'TROCA_DE_UNIDADE' | 'CANCELAMENTO'
		cliente: string
		unidadeAtual: string
		unidadeNova: string | null
		motivo: string
		solicitante: string
		criadaEm: Date
	}[]
}

/** A01 ligada à API. A tela continua sem saber de onde o dado vem — ver `VisaoGeral.tsx`. */
export function VisaoGeralConectada({ iniciais }: { iniciais: string }) {
	const leitura = useLeitura<VisaoGeralLida>('/hub/admin/visao-geral')
	const navbar = { ativa: 'visao-geral' as const, iniciais, acao: { rotulo: 'Nova ação', icone: Plus } }
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { negociacoesAtivas, vendas, decisoes } = leitura.dados
	const agora = new Date()
	const maisAntiga = decisoes[0]

	async function decidir(id: string, decisao: 'aprovar' | 'recusar') {
		if (decisao === 'aprovar') {
			await chamarApi(`/solicitacoes/${id}/aprovar`, { metodo: 'POST', corpo: {} })
		} else {
			// Provisório: recusar exige motivo e o pen não desenha onde escrevê-lo. Lacuna de
			// desenho registrada na PR; troca por um diálogo quando ele existir.
			const motivo = window.prompt('Motivo da recusa')?.trim()
			if (!motivo) return
			await chamarApi(`/solicitacoes/${id}/recusar`, { metodo: 'POST', corpo: { motivo } })
		}
		leitura.recarregar()
	}

	return (
		<VisaoGeralAdmin
			iniciais={iniciais}
			periodo={mesPorExtenso(agora)}
			negociacoesAtivas={{
				valor: negociacoesAtivas.total,
				detalhe: `${negociacoesAtivas.iniciadasNaSemana} ${negociacoesAtivas.iniciadasNaSemana === 1 ? 'iniciada' : 'iniciadas'} na semana`,
			}}
			vendasNoMes={{ valor: vendas.noMes, detalhe: `${vendas.noMesAnterior} no mês anterior` }}
			detalheDecisoes={
				maisAntiga ? `A mais antiga ${tempoDesde(maisAntiga.criadaEm, agora)}` : 'Nenhuma esperando'
			}
			decisoes={decisoes.map(d => ({
				id: d.id,
				tipo: d.tipo === 'TROCA_DE_UNIDADE' ? 'troca' : 'cancelamento',
				detalhe:
					d.tipo === 'TROCA_DE_UNIDADE' && d.unidadeNova
						? `${d.cliente} · de ${d.unidadeAtual} para ${d.unidadeNova} · ${d.motivo}`
						: `${d.cliente} · ${d.motivo}`,
				pedidoPor: d.solicitante,
				quando: tempoDesde(d.criadaEm, agora),
			}))}
			aoDecidir={decidir}
		/>
	)
}
