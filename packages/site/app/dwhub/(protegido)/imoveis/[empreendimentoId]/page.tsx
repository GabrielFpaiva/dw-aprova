'use client'

import { useParams } from 'next/navigation'
import { Suspense } from 'react'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { UnidadesConectada } from '@/components/hub/gerente/conectadas/UnidadesConectada'

/** A aba e a busca moram na URL (`useSearchParams`): a página embrulha em `Suspense`. */
export default function UnidadesPage() {
	return (
		<Suspense fallback={null}>
			<Tela />
		</Suspense>
	)
}

function Tela() {
	const { empreendimentoId } = useParams<{ empreendimentoId: string }>()
	return (
		<ExigePapel papeis={['GERENTE', 'CORRETOR']} pagina="Imóveis">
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
