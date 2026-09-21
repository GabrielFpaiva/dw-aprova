'use client'

import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { duracaoDesde } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type EstadoLeadFila, LeadsParaRecuperar } from '../LeadsParaRecuperar'

/** O que `GET /hub/admin/leads` devolve (FilaDeLeadsOutputSchema, na API). */
interface FilaLida {
	indicadores: {
		naFila: number
		novosNaSemana: number
		contatoPendente: number
		contatoParado: number
		recuperadosNoMes: number
		recuperadosSobreContatados: number
	}
	contagem: Record<'TODOS' | EstadoLeadFila, number>
	leads: {
		id: string
		nome: string
		cpf: string
		motivo: null
		corretor: string | null
		desdeEm: Date
		estado: EstadoLeadFila
	}[]
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** A02 ligada à API. */
export function LeadsConectada({ iniciais }: { iniciais: string }) {
	const [aba, setAba] = useState<'TODOS' | EstadoLeadFila>('TODOS')
	const leitura = useLeitura<FilaLida>(
		aba === 'TODOS' ? '/hub/admin/leads' : `/hub/admin/leads?estado=${aba}`,
	)
	const navbar = { ativa: 'leads' as const, iniciais, acao: { rotulo: 'Novo lead', icone: UserPlus } }
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { indicadores: i, contagem, leads } = leitura.dados
	const agora = new Date()
	return (
		<LeadsParaRecuperar
			iniciais={iniciais}
			filtroCorretor="Todos os corretores"
			bloqueados={{ valor: i.naFila, detalhe: `${plural(i.novosNaSemana, 'novo', 'novos')} esta semana` }}
			contatoPendente={{
				valor: i.contatoPendente,
				detalhe: `${plural(i.contatoParado, 'parado', 'parados')} há mais de 2 dias`,
			}}
			recuperadosNoMes={{
				valor: i.recuperadosNoMes,
				detalhe: `${i.recuperadosSobreContatados}% dos contatados`,
			}}
			contagem={contagem}
			abaAtiva={aba}
			aoTrocarAba={setAba}
			leads={leads.map(l => ({
				id: l.id,
				nome: l.nome,
				cpf: l.cpf,
				motivo: l.motivo ?? '—',
				corretor: l.corretor ?? '—',
				espera: duracaoDesde(l.desdeEm, agora),
				estado: l.estado,
			}))}
		/>
	)
}
