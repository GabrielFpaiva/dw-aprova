'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { ImoveisConectada } from '@/components/hub/admin/conectadas/ImoveisConectada'

export default function ImoveisPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'ADMIN_IMOVEIS']} pagina="Imóveis">
			{iniciais => <ImoveisConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
