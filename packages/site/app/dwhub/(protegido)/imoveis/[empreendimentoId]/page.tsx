'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { UnidadesConectada } from '@/components/hub/admin/conectadas/UnidadesConectada'

export default function UnidadesPage() {
	const { empreendimentoId } = useParams<{ empreendimentoId: string }>()
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'ADMIN_IMOVEIS']} pagina="Imóveis">
			{iniciais => <UnidadesConectada empreendimentoId={empreendimentoId} iniciais={iniciais} />}
		</ExigePapel>
	)
}
