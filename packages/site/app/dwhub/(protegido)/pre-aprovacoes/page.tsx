'use client'

import { FilaDePreAprovacoesConectada } from '@/components/hub/corretor/conectadas/FilaDePreAprovacoesConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** A fila da pré-aprovação do app (task 29, frente 4): o corretor vê a carteira dele, o Gerente vê todas. */
export default function PreAprovacoesPage() {
	return (
		<ExigePapel papeis={['GERENTE', 'CORRETOR']} pagina="Pré-aprovações">
			{(iniciais, perfil) => (
				<FilaDePreAprovacoesConectada
					iniciais={iniciais}
					papel={perfil.papel === 'GERENTE' ? 'GERENTE' : 'CORRETOR'}
				/>
			)}
		</ExigePapel>
	)
}
