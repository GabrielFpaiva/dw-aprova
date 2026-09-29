'use client'

import { Calculator, UserPlus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { tempoDesde } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import type { Perfil } from '@/lib/hub/perfil'
import { NAVBAR_DO_CORRESPONDENTE } from '../../correspondente/conectadas/navbar'
import { useNovaSimulacao } from '../../correspondente/conectadas/useNovaSimulacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { EtapaCliente } from '../../etapas'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { type AbaClientes, Clientes } from '../Clientes'
import { NAVBAR_DO_DONO } from '../navbar'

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
		processoId: string | null
		atualizadoEm: Date
		etapa: EtapaCliente
	}[]
}

/**
 * Para onde a linha leva. O Dono abre a A04; o correspondente, que não tem a A04, abre o processo
 * dele (C02). Cliente sem processo não leva a lugar nenhum para ele.
 */
export function destinoDoCliente(
	correspondente: boolean,
	cliente: { id: string; processoId: string | null },
): string | undefined {
	if (!correspondente) return `/dwhub/clientes/${cliente.id}`
	return cliente.processoId ? `/dwhub/financiamentos/${cliente.processoId}` : undefined
}

/**
 * A03 ligada à API. O correspondente abre a mesma tela, recortada pela API nos clientes dos
 * processos dele, com a linha levando ao processo (`destinoDoCliente`) e sem "Novo cliente": ele
 * não fala com o cliente.
 */
export function ClientesConectada({ iniciais, papel }: { iniciais: string; papel: Perfil['papel'] }) {
	const correspondente = papel === 'CORRESPONDENTE'
	const novaSimulacao = useNovaSimulacao()
	/**
	 * O Dono cadastra cliente desde 28/09 (B14 com o menu dele): o cliente vai para o corretor com
	 * menos clientes em atendimento.
	 */
	const navbarDoPapel = correspondente
		? {
				...NAVBAR_DO_CORRESPONDENTE,
				acao: {
					rotulo: 'Nova simulação',
					icone: Calculator,
					aoClicar: novaSimulacao.abrir,
				},
			}
		: {
				...NAVBAR_DO_DONO,
				acao: {
					rotulo: 'Novo cliente',
					icone: UserPlus,
					aoClicar: () => navegar('/dwhub/clientes/novo'),
				},
			}
	const [aba, setAba] = useState<AbaClientes>('TODOS')
	const leitura = useLeitura<CarteiraLida>(
		aba === 'TODOS' ? '/hub/admin/clientes' : `/hub/admin/clientes?aba=${aba}`,
		// a mesma lista recortada: a troca mantém a tela e a barra do topo avisa
		{ manterAoTrocar: true },
	)
	const navbar = { ativa: 'clientes' as const, iniciais, ...navbarDoPapel }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A03}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const agora = new Date()
	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Clientes
				iniciais={iniciais}
				escopo={correspondente ? 'clientes dos seus processos' : undefined}
				navbarDoPapel={navbarDoPapel}
				contagem={leitura.dados.contagem}
				abaAtiva={aba}
				aoTrocarAba={setAba}
				clientes={leitura.dados.clientes.map(c => ({
					id: c.id,
					nome: c.nome,
					href: destinoDoCliente(correspondente, c),
					cpf: c.cpf,
					unidade: c.unidade,
					corretor: c.corretor ?? '—',
					correspondente: c.correspondente,
					atualizado: tempoDesde(c.atualizadoEm, agora),
					etapa: c.etapa,
				}))}
			/>
			<AnimatePresence>{novaSimulacao.dialogo}</AnimatePresence>
		</EsmaeceAoRecarregar>
	)
}
