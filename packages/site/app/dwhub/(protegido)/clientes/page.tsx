'use client'

import { ClientesDoCorretorConectada } from '@/components/hub/corretor/conectadas/ClientesConectada'
import { ClientesConectada } from '@/components/hub/dono/conectadas/ClientesConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'

export default function ClientesPage() {
	return (
		<ExigePapel papeis={['DONO', 'CORRESPONDENTE', 'CORRETOR']} pagina="Clientes">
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
