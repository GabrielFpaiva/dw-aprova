'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { InteressesConectada } from '@/components/hub/corretor/conectadas/InteressesConectada'

/** A fila de interesses é do corretor: ninguém mais atende manifestação de interesse. */
export default function InteressesPage() {
	return (
		<ExigePapel papeis={['CORRETOR']} pagina="Interesses">
			{iniciais => <InteressesConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
