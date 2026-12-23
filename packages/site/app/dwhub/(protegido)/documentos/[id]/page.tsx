'use client'

import { useParams } from 'next/navigation'
import { DocumentoConectada } from '@/components/hub/correspondente/conectadas/DocumentoConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/**
 * C03 · Documento em revisão. A gerente abre também (revisão da #441): no processo sem correspondente, é ela quem
 * aprova e devolve, e a leitura da API a deixa ler qualquer documento.
 */
export default function DocumentoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE', 'GERENTE']} pagina="Documento">
			{(iniciais, perfil) => (
				<DocumentoConectada
					id={id}
					iniciais={iniciais}
					nome={perfil.nome}
					daGerente={perfil.papel === 'GERENTE'}
				/>
			)}
		</ExigePapel>
	)
}
