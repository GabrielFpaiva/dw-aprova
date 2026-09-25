'use client'

import { ImoveisConectada as ImoveisDoCorretorConectada } from '@/components/hub/corretor/conectadas/ImoveisConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { ImoveisConectada } from '@/components/hub/dono/conectadas/ImoveisConectada'

export default function ImoveisPage() {
	return (
		<ExigePapel papeis={['DONO', 'CORRETOR']} pagina="Imóveis">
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
