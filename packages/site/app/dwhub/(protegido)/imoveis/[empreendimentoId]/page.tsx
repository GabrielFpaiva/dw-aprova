'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { UnidadesConectada } from '@/components/hub/dono/conectadas/UnidadesConectada'

export default function UnidadesPage() {
	const { empreendimentoId } = useParams<{ empreendimentoId: string }>()
	return (
		<ExigePapel papeis={['DONO']} pagina="Imóveis">
			{iniciais => <UnidadesConectada empreendimentoId={empreendimentoId} iniciais={iniciais} />}
		</ExigePapel>
	)
}
