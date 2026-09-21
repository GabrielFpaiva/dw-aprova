'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { NegociacaoConectada } from '@/components/hub/admin/conectadas/NegociacaoConectada'

export default function NegociacaoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Negociações">
			{iniciais => <NegociacaoConectada id={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
