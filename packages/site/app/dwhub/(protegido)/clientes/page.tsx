'use client'

import { ClientesConectada } from '@/components/hub/admin/conectadas/ClientesConectada'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'

export default function ClientesPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'CORRESPONDENTE']} pagina="Clientes">
			{(iniciais, perfil) => <ClientesConectada iniciais={iniciais} papel={perfil.papel} />}
		</ExigePapel>
	)
}
