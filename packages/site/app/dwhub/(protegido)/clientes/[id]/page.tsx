'use client'

import { useParams } from 'next/navigation'
import { ClienteConectada } from '@/components/hub/gerente/conectadas/ClienteConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** A04 (administrador) e B16 (corretor, só a carteira dele). */
export default function ClientePage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['GERENTE', 'CORRETOR']} pagina="Clientes">
			{(iniciais, perfil) => (
				<ClienteConectada id={id} iniciais={iniciais} doCorretor={perfil.papel === 'CORRETOR'} />
			)}
		</ExigePapel>
	)
}
