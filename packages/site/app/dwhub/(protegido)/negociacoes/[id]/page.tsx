'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { NegociacaoConectada } from '@/components/hub/admin/conectadas/NegociacaoConectada'
import { NegociacaoDoCorretorConectada } from '@/components/hub/corretor/conectadas/NegociacaoConectada'

export default function NegociacaoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'CORRETOR']} pagina="Negociações">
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
