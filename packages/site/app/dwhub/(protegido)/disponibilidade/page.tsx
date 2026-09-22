'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { DisponibilidadeConectada } from '@/components/hub/correspondente/conectadas/DisponibilidadeConectada'

export default function DisponibilidadePage() {
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Minha disponibilidade">
			{(iniciais, perfil) => <DisponibilidadeConectada iniciais={iniciais} id={perfil.id} />}
		</ExigePapel>
	)
}
