'use client'

import { Suspense } from 'react'
import { FilaDoFinanceiroConectada } from '@/components/hub/financeiro/conectadas/FilaDoFinanceiroConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** A fila do financeiro (task 69): quem registra o pós-conformidade, o Gerente e o financeiro. */
export default function FinanceiroPage() {
	return (
		// a aba mora na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['FINANCEIRO', 'GERENTE']} pagina="Financeiro">
				{(iniciais, perfil) => <FilaDoFinanceiroConectada iniciais={iniciais} papel={perfil.papel} />}
			</ExigePapel>
		</Suspense>
	)
}
