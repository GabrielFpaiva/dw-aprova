'use client'

import { Handshake } from 'lucide-react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { dinheiro, tempoDesde } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { SituacaoNegociacao } from '../../etapas'
import { type AbaNegociacoes, Negociacoes } from '../Negociacoes'

/** O que `GET /hub/admin/negociacoes` devolve (ListaDeNegociacoesOutputSchema, na API). */
interface ListaLida {
	contagem: Record<AbaNegociacoes, number>
	negociacoes: {
		id: string
		cliente: string
		unidade: string
		corretor: string
		valor: string
		atualizadoEm: Date
		situacao: SituacaoNegociacao
	}[]
}

/** A05 ligada à API. */
export function NegociacoesConectada({ iniciais }: { iniciais: string }) {
	const [aba, setAba] = useState<AbaNegociacoes>('ATIVAS')
	const leitura = useLeitura<ListaLida>(`/hub/admin/negociacoes?aba=${aba}`)
	const navbar = {
		ativa: 'negociacoes' as const,
		iniciais,
		acao: { rotulo: 'Iniciar negociação', icone: Handshake },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const agora = new Date()
	return (
		<Negociacoes
			iniciais={iniciais}
			filtroEmpreendimento="Todos os empreendimentos"
			contagem={leitura.dados.contagem}
			abaAtiva={aba}
			aoTrocarAba={setAba}
			negociacoes={leitura.dados.negociacoes.map(n => ({
				id: n.id,
				cliente: n.cliente,
				href: `/dwhub/negociacoes/${n.id}`,
				unidade: n.unidade,
				corretor: n.corretor,
				valor: dinheiro(n.valor),
				atualizado: tempoDesde(n.atualizadoEm, agora),
				situacao: n.situacao,
			}))}
		/>
	)
}
