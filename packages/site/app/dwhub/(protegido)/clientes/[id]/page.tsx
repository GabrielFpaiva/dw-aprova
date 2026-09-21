'use client'

import { useParams } from 'next/navigation'
import { ClienteConectada } from '@/components/hub/admin/conectadas/ClienteConectada'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'

export default function ClientePage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Clientes">
			{iniciais => <ClienteConectada id={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
