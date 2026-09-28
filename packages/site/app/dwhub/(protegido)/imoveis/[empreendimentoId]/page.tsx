'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { UnidadesConectada } from '@/components/hub/dono/conectadas/UnidadesConectada'

export default function UnidadesPage() {
	const { empreendimentoId } = useParams<{ empreendimentoId: string }>()
	return (
		<ExigePapel papeis={['DONO', 'CORRETOR']} pagina="Imóveis">
			{(iniciais, perfil) => (
				<UnidadesConectada
					empreendimentoId={empreendimentoId}
					iniciais={iniciais}
					// o corretor chega pelo "Ver detalhes" da B10, e só lê (UnidadesDoEmpreendimento)
					consulta={perfil.papel === 'CORRETOR'}
				/>
			)}
		</ExigePapel>
	)
}
