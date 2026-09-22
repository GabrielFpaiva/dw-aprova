'use client'

import { ClientesConectada } from '@/components/hub/admin/conectadas/ClientesConectada'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { ClientesDoCorretorConectada } from '@/components/hub/corretor/conectadas/ClientesConectada'

export default function ClientesPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'CORRESPONDENTE', 'CORRETOR']} pagina="Clientes">
			{(iniciais, perfil) =>
				perfil.papel === 'CORRETOR' ? (
					<ClientesDoCorretorConectada iniciais={iniciais} />
				) : (
					<ClientesConectada iniciais={iniciais} papel={perfil.papel} />
				)
			}
		</ExigePapel>
	)
}
