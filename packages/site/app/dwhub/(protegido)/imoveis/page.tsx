'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { ImoveisConectada } from '@/components/hub/admin/conectadas/ImoveisConectada'
import { ImoveisConectada as ImoveisDoCorretorConectada } from '@/components/hub/corretor/conectadas/ImoveisConectada'

export default function ImoveisPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'ADMIN_IMOVEIS', 'CORRETOR']} pagina="Imóveis">
			{(iniciais, perfil) =>
				perfil.papel === 'CORRETOR' ? (
					<ImoveisDoCorretorConectada iniciais={iniciais} />
				) : (
					<ImoveisConectada iniciais={iniciais} />
				)
			}
		</ExigePapel>
	)
}
