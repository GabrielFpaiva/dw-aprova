'use client'

import { useParams } from 'next/navigation'
import { DocumentoConectada } from '@/components/hub/correspondente/conectadas/DocumentoConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

export default function DocumentoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Documento">
			{(iniciais, perfil) => <DocumentoConectada id={id} iniciais={iniciais} nome={perfil.nome} />}
		</ExigePapel>
	)
}
