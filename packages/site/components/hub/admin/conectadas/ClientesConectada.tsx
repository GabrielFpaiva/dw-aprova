'use client'

import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { tempoDesde } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { EtapaCliente } from '../../etapas'
import { type AbaClientes, Clientes } from '../Clientes'

/** O que `GET /hub/admin/clientes` devolve (CarteiraDeClientesOutputSchema, na API). */
interface CarteiraLida {
	contagem: Record<AbaClientes, number>
	clientes: {
		id: string
		nome: string
		cpf: string
		unidade: string | null
		corretor: string | null
		correspondente: string | null
		atualizadoEm: Date
		etapa: EtapaCliente
	}[]
}

/** A03 ligada à API. */
export function ClientesConectada({ iniciais }: { iniciais: string }) {
	const [aba, setAba] = useState<AbaClientes>('TODOS')
	const leitura = useLeitura<CarteiraLida>(
		aba === 'TODOS' ? '/hub/admin/clientes' : `/hub/admin/clientes?aba=${aba}`,
	)
	const navbar = { ativa: 'clientes' as const, iniciais, acao: { rotulo: 'Novo cliente', icone: UserPlus } }
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const agora = new Date()
	return (
		<Clientes
			iniciais={iniciais}
			filtroCorretor="Todos os corretores"
			contagem={leitura.dados.contagem}
			abaAtiva={aba}
			aoTrocarAba={setAba}
			clientes={leitura.dados.clientes.map(c => ({
				id: c.id,
				nome: c.nome,
				href: `/dwhub/clientes/${c.id}`,
				cpf: c.cpf,
				unidade: c.unidade,
				corretor: c.corretor ?? '—',
				correspondente: c.correspondente,
				atualizado: tempoDesde(c.atualizadoEm, agora),
				etapa: c.etapa,
			}))}
		/>
	)
}
