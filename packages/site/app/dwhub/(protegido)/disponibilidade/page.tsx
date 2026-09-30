'use client'

import { DisponibilidadeConectada } from '@/components/hub/correspondente/conectadas/DisponibilidadeConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

export default function DisponibilidadePage() {
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Minha disponibilidade">
			{(iniciais, perfil) => <DisponibilidadeConectada iniciais={iniciais} id={perfil.id} />}
		</ExigePapel>
	)
}
