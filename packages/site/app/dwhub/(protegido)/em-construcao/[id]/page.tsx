'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { EmConstrucaoConectada } from '@/components/hub/perfil/conectadas/EmConstrucaoConectada'

/** G06 · Ainda não implementado: qualquer papel interno chega aqui por um botão sem destino. */
export default function EmConstrucaoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRETOR', 'CORRESPONDENTE', 'GERENTE']} pagina="Ainda não implementado">
			{(iniciais, perfil) => <EmConstrucaoConectada id={id} iniciais={iniciais} papel={perfil.papel} />}
		</ExigePapel>
	)
}
