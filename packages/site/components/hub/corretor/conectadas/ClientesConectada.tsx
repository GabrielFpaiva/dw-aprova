'use client'

import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { caminhoDaCarteira } from '@/lib/hub/buscaNaCarteira'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { tempoDesde } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { useAtrasado } from '@/lib/hub/useAtrasado'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import type { AbaDeClientes, ClienteDoCorretor, EtapaDoCliente } from '../Clientes'
import { ClientesDoCorretor } from '../Clientes'
import { NAVBAR_DO_CORRETOR } from './navbar'

/** O que `GET /hub/corretor/clientes` devolve (CarteiraDoCorretorOutputSchema, na API). */
interface CarteiraLida {
	contagem: Record<AbaDeClientes, number>
	clientes: {
		id: string
		nome: string
		cpf: string
		unidade: string | null
		correspondente: string | null
		atualizadoEm: Date
		etapa: EtapaDoCliente
		telefone: string | null
		negociacaoId: string | null
	}[]
}

/** B04 ligada à API. */
export function ClientesDoCorretorConectada({ iniciais }: { iniciais: string }) {
	const [aba, setAba] = useState<AbaDeClientes>('TODOS')
	const [busca, setBusca] = useState('')
	/** A busca vai à API, depois de parar de digitar: a lista chega com 50 linhas no máximo (item 33). */
	const buscaAtrasada = useAtrasado(busca)
	const leitura = useLeitura<CarteiraLida>(caminhoDaCarteira(aba, buscaAtrasada), {
		manterAoTrocar: true,
	})
	const aoNovoCliente = () => navegar('/dwhub/clientes/novo')
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Novo cliente', icone: UserPlus, aoClicar: aoNovoCliente },
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.B04}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const agora = new Date()
	const clientes: ClienteDoCorretor[] = leitura.dados.clientes.map(c => ({
		id: c.id,
		nome: c.nome,
		href: `/dwhub/clientes/${c.id}`,
		cpf: c.cpf,
		unidade: c.unidade,
		correspondente: c.correspondente,
		atualizado: tempoDesde(c.atualizadoEm, agora),
		etapa: c.etapa,
		negociacaoHref: c.negociacaoId ? `/dwhub/negociacoes/${c.negociacaoId}` : undefined,
		telefone: c.telefone,
	}))

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<ClientesDoCorretor
				iniciais={iniciais}
				contagem={leitura.dados.contagem}
				abaAtiva={aba}
				busca={busca}
				clientes={clientes}
				aoTrocarAba={setAba}
				aoBuscar={setBusca}
				aoNovoCliente={aoNovoCliente}
			/>
		</EsmaeceAoRecarregar>
	)
}
