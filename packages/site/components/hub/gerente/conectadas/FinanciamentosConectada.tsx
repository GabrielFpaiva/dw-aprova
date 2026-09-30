'use client'

import { Calculator } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { duracaoDesde } from '@/lib/hub/formatar'
import { useBuscaNaUrl, useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { NAVBAR_DO_CORRESPONDENTE } from '../../correspondente/conectadas/navbar'
import { useNovaSimulacao } from '../../correspondente/conectadas/useNovaSimulacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { EtapaBancaria } from '../../etapas'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { type AbaFinanciamentos, Financiamentos } from '../Financiamentos'

/** O que `GET /hub/admin/financiamentos` devolve (FilaDeProcessosOutputSchema, na API). */
interface FilaLida {
	indicadores: {
		abertos: number
		diasMediosEmAnalise: number
		emPendencia: number
		pendenciasAbertas: number
		conformesNoMes: number
		contratosNoMes: number
	}
	contagem: Record<AbaFinanciamentos, number>
	processos: {
		id: string
		cliente: string
		unidade: string
		correspondente: string | null
		protocolo: string | null
		paradoDesdeEm: Date
		etapa: EtapaBancaria
	}[]
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

const ETAPAS: readonly AbaFinanciamentos[] = [
	'DOCUMENTOS',
	'SIMULACAO',
	'ASSINATURA',
	'ENVIADO',
	'EM_ANALISE',
	'INCONFORME',
]

/**
 * A07 ligada à API, na visão do correspondente: a API recorta nos processos dele (o "Ver todos" da
 * C01). É só dele desde a fase 2E; o Gerente vê o processo dentro da negociação.
 */
export function FinanciamentosConectada({ iniciais }: { iniciais: string }) {
	const novaSimulacao = useNovaSimulacao()
	const navbarDoPapel = {
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Nova simulação', icone: Calculator, aoClicar: novaSimulacao.abrir },
	}
	/** A aba e a busca moram na URL (`?etapa=&busca=`, task 20) e vão à API: a fila chega com 50 linhas. */
	const { consulta, trocar } = useFiltrosNaUrl()
	const aba = lerFiltro(consulta, 'etapa', ETAPAS) ?? 'TODOS'
	const busca = useBuscaNaUrl(consulta, trocar)
	const leitura = useLeitura<FilaLida>(
		caminhoComFiltros('/hub/admin/financiamentos', {
			etapa: aba === 'TODOS' ? null : aba,
			busca: busca.aplicada,
		}),
		// a mesma lista recortada: a troca mantém a tela e a barra do topo avisa
		{ manterAoTrocar: true },
	)
	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Nova simulação', icone: Calculator },
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A07}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { indicadores: i, contagem, processos } = leitura.dados
	const agora = new Date()
	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Financiamentos
				iniciais={iniciais}
				navbarDoPapel={navbarDoPapel}
				ativos={{
					valor: i.abertos,
					detalhe: `Média de ${plural(i.diasMediosEmAnalise, 'dia', 'dias')} em análise`,
				}}
				pendencias={{
					valor: i.emPendencia,
					detalhe: `${plural(i.pendenciasAbertas, 'correção', 'correções')} com o corretor`,
				}}
				aprovadosNoMes={{
					valor: i.conformesNoMes,
					detalhe: `${plural(i.contratosNoMes, 'contrato assinado', 'contratos assinados')}`,
				}}
				contagem={contagem}
				abaAtiva={aba}
				aoTrocarAba={nova => trocar({ etapa: nova === 'TODOS' ? null : nova })}
				busca={busca.texto}
				aoBuscar={busca.aoMudar}
				processos={processos.map(p => ({
					id: p.id,
					cliente: p.cliente,
					href: `/dwhub/financiamentos/${p.id}`,
					unidade: p.unidade,
					correspondente: p.correspondente ?? '—',
					protocolo: p.protocolo,
					paradoHa: duracaoDesde(p.paradoDesdeEm, agora),
					etapa: p.etapa,
				}))}
			/>
			<AnimatePresence>{novaSimulacao.dialogo}</AnimatePresence>
		</EsmaeceAoRecarregar>
	)
}
