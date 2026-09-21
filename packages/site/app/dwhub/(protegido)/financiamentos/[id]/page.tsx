'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { ProcessoConectada } from '@/components/hub/admin/conectadas/ProcessoConectada'

export default function ProcessoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Financiamentos">
			{iniciais => <ProcessoConectada id={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
