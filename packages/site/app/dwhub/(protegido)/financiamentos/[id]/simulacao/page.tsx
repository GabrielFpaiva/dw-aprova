'use client'

import { useParams } from 'next/navigation'
import { CadastrarSimulacaoConectada } from '@/components/hub/correspondente/conectadas/CadastrarSimulacaoConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'

/** C04. O corretor também simula, na carteira dele (task 66, decisão 8 da reunião de 29/09). */
export default function CadastrarSimulacaoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE', 'CORRETOR']} pagina="Cadastrar simulação">
			{(iniciais, perfil) => (
				<CadastrarSimulacaoConectada
					id={id}
					iniciais={iniciais}
					pelo={perfil.papel === 'CORRETOR' ? 'CORRETOR' : 'CORRESPONDENTE'}
				/>
			)}
		</ExigePapel>
	)
}
