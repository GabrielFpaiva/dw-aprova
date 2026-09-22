'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { DocumentosConectada } from '@/components/hub/corretor/conectadas/DocumentosConectada'

/** A ficha de documentos de um cliente (B09). O corretor anexa; o correspondente revisa na C03. */
export default function DocumentosDoClientePage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRETOR']} pagina="Documentos">
			{iniciais => <DocumentosConectada clienteId={id} iniciais={iniciais} />}
		</ExigePapel>
	)
}
