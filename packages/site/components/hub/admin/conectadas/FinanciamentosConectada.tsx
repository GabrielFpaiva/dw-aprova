'use client'

import { Calculator } from 'lucide-react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { duracaoDesde } from '@/lib/hub/formatar'
import type { Perfil } from '@/lib/hub/perfil'
import { NAVBAR_DO_CORRESPONDENTE } from '../../correspondente/conectadas/navbar'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { EtapaBancaria } from '../../etapas'
import { type AbaFinanciamentos, Financiamentos } from '../Financiamentos'

/** O que `GET /hub/admin/financiamentos` devolve (FilaDeProcessosOutputSchema, na API). */
interface FilaLida {
	indicadores: {
		abertos: number
		diasMediosEmAnalise: number
		emPendencia: number
		retornosSemResolucao: number
		aprovadosNoMes: number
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

/** A07 ligada à API. Para o correspondente, a API recorta nos processos dele (o "Ver todos" da C01). */
export function FinanciamentosConectada({ iniciais, papel }: { iniciais: string; papel: Perfil['papel'] }) {
	const correspondente = papel === 'CORRESPONDENTE'
	const navbarDoPapel = correspondente ? NAVBAR_DO_CORRESPONDENTE : undefined
	const [aba, setAba] = useState<AbaFinanciamentos>('TODOS')
	const leitura = useLeitura<FilaLida>(
		aba === 'TODOS' ? '/hub/admin/financiamentos' : `/hub/admin/financiamentos?etapa=${aba}`,
	)
	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		acao: { rotulo: 'Nova simulação', icone: Calculator },
		...navbarDoPapel,
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { indicadores: i, contagem, processos } = leitura.dados
	const agora = new Date()
	return (
		<Financiamentos
			iniciais={iniciais}
			filtroCorrespondente={correspondente ? 'Seus processos' : 'Todos os correspondentes'}
			navbarDoPapel={navbarDoPapel}
			ativos={{
				valor: i.abertos,
				detalhe: `Média de ${plural(i.diasMediosEmAnalise, 'dia', 'dias')} em análise`,
			}}
			pendencias={{
				valor: i.emPendencia,
				detalhe: `${plural(i.retornosSemResolucao, 'retorno', 'retornos')} sem resolução`,
			}}
			aprovadosNoMes={{
				valor: i.aprovadosNoMes,
				detalhe: `${plural(i.contratosNoMes, 'contrato emitido', 'contratos emitidos')}`,
			}}
			contagem={contagem}
			abaAtiva={aba}
			aoTrocarAba={setAba}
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
	)
}
