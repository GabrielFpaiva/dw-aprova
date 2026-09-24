'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { AlertasConectada } from '@/components/hub/perfil/conectadas/AlertasConectada'

/** G04 · alertas por e-mail: de todo papel interno, pelo menu do avatar ("Alertas por e-mail"). */
export default function AlertasPage() {
	return (
		<ExigePapel
			papeis={['CORRETOR', 'CORRESPONDENTE', 'ADMIN_GERAL', 'ADMIN_IMOVEIS']}
			pagina="Alertas por e-mail"
		>
			{iniciais => <AlertasConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
