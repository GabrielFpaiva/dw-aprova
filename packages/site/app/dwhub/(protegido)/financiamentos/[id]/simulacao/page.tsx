'use client'

import { useParams, useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { CadastrarSimulacaoConectada } from '@/components/hub/correspondente/conectadas/CadastrarSimulacaoConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/**
 * C04. O corretor também simula, na carteira dele (task 66, decisão 8 da reunião de 29/09). `?volta=`
 * diz de onde ele veio (a B16); a C04 só a aceita se for tela dele. Lê a URL: embrulha em `Suspense`. A gerente
 * (21/12) simula no lugar do correspondente, pela mesma tela dele.
 */
export default function CadastrarSimulacaoPage() {
	return (
		<Suspense fallback={null}>
			<Tela />
		</Suspense>
	)
}

function Tela() {
	const { id } = useParams<{ id: string }>()
	const volta = useSearchParams().get('volta')
	return (
		<ExigePapel papeis={['CORRESPONDENTE', 'CORRETOR', 'GERENTE']} pagina="Cadastrar simulação">
			{(iniciais, perfil) => (
				<CadastrarSimulacaoConectada
					id={id}
					iniciais={iniciais}
					pelo={perfil.papel === 'CORRETOR' ? 'CORRETOR' : 'CORRESPONDENTE'}
					volta={volta}
				/>
			)}
		</ExigePapel>
	)
}
