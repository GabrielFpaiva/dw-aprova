'use client'

import { useParams } from 'next/navigation'
import { ClienteConectada } from '@/components/hub/admin/conectadas/ClienteConectada'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'

/** A04 (administrador) e B16 (corretor, só a carteira dele). */
export default function ClientePage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'CORRETOR']} pagina="Clientes">
			{(iniciais, perfil) => (
				<ClienteConectada id={id} iniciais={iniciais} doCorretor={perfil.papel === 'CORRETOR'} />
			)}
		</ExigePapel>
	)
}
