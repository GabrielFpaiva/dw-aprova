'use client'

import { FollowUpsConectada } from '@/components/hub/followup/FollowUpsConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/**
 * Follow-up mensal (task 71): o corretor vê os clientes dele que esperam o contato de volta; o Gerente,
 * todos. A mesma rota por papel, como `/dwhub/leads`, e na mesma área do menu.
 */
export default function FollowUpsPage() {
	return (
		<ExigePapel papeis={['CORRETOR', 'GERENTE']} pagina="Follow-up">
			{(iniciais, perfil) => (
				<FollowUpsConectada iniciais={iniciais} doGerente={perfil.papel === 'GERENTE'} />
			)}
		</ExigePapel>
	)
}
