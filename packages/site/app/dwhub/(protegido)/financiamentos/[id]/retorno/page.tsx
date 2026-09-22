'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { RegistrarRetornoConectada } from '@/components/hub/correspondente/conectadas/RegistrarRetornoConectada'

export default function RegistrarRetornoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Registrar retorno da Caixa">
			{iniciais => <RegistrarRetornoConectada id={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
