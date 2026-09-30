'use client'

import { useParams } from 'next/navigation'
import { NegociacaoDoCorretorConectada } from '@/components/hub/corretor/conectadas/NegociacaoConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { NegociacaoConectada } from '@/components/hub/gerente/conectadas/NegociacaoConectada'

export default function NegociacaoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['GERENTE', 'CORRETOR']} pagina="Negociações">
			{(iniciais, perfil) =>
				perfil.papel === 'CORRETOR' ? (
					<NegociacaoDoCorretorConectada id={id} iniciais={iniciais} />
				) : (
					<NegociacaoConectada id={id} iniciais={iniciais} />
				)
			}
		</ExigePapel>
	)
}
