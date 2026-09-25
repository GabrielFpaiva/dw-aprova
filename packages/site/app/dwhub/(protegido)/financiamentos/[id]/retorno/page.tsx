'use client'

import { useParams } from 'next/navigation'
import { RegistrarRetornoConectada } from '@/components/hub/correspondente/conectadas/RegistrarRetornoConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'

export default function RegistrarRetornoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Registrar retorno da Caixa">
			{iniciais => <RegistrarRetornoConectada id={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
