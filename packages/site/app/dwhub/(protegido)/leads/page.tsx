'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { LeadsConectada } from '@/components/hub/admin/conectadas/LeadsConectada'
import { LeadsDoCorretorConectada } from '@/components/hub/corretor/conectadas/LeadsConectada'

export default function LeadsPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'CORRETOR']} pagina="Leads">
			{(iniciais, perfil) =>
				perfil.papel === 'CORRETOR' ? (
					<LeadsDoCorretorConectada iniciais={iniciais} nome={perfil.nome} />
				) : (
					<LeadsConectada iniciais={iniciais} />
				)
			}
		</ExigePapel>
	)
}
