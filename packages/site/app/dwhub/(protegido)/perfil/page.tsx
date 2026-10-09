'use client'

import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { MeuPerfilConectada } from '@/components/hub/perfil/conectadas/MeuPerfilConectada'

/** Meu perfil (task 92): de todo papel interno, pelo menu do avatar ("Meu perfil"). */
export default function PerfilPage() {
	return (
		<ExigePapel papeis={['CORRETOR', 'CORRESPONDENTE', 'GERENTE', 'FINANCEIRO']} pagina="Meu perfil">
			{iniciais => <MeuPerfilConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
