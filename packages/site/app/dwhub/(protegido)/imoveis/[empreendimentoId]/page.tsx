'use client'

import { useParams } from 'next/navigation'
import { ImoveisConectada as ImoveisDoCorretorConectada } from '@/components/hub/corretor/conectadas/ImoveisConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { EditarEmpreendimentoConectada } from '@/components/hub/gerente/conectadas/FormularioDeEmpreendimentoConectada'

/**
 * O empreendimento. Era a A10, as unidades dele; desde a task 93 (reunião de 08/10) ninguém cadastra unidade,
 * e o endereço continua por causa dos links que já apontam para ele (A04, A06, a A09): o Gerente cai na
 * edição do empreendimento, e o corretor, no estoque (B10).
 */
export default function EmpreendimentoPage() {
	const { empreendimentoId } = useParams<{ empreendimentoId: string }>()
	return (
		<ExigePapel papeis={['GERENTE', 'CORRETOR']} pagina="Imóveis">
			{(iniciais, perfil) =>
				perfil.papel === 'CORRETOR' ? (
					<ImoveisDoCorretorConectada iniciais={iniciais} />
				) : (
					<EditarEmpreendimentoConectada iniciais={iniciais} empreendimentoId={empreendimentoId} />
				)
			}
		</ExigePapel>
	)
}
