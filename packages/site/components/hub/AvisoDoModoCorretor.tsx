'use client'

import { BriefcaseBusiness, LayoutDashboard } from 'lucide-react'
import { useContext } from 'react'
import { trocarDeModo } from '@/lib/hub/modo'
import { PerfilDoHubContext } from '@/lib/hub/perfil'
import { Botao } from './Botao'

/**
 * No modo corretor (task 118, passo 3), a gerente vê em toda tela que está nele e volta num toque. Desde a task 124 a
 * volta mora aqui, e não no menu do avatar; e não nas Configurações, que são de gerente: no modo, o `ExigePapel` não
 * as abre. Fora do modo (e na API de antes, sem o campo), nada aparece.
 */
export function AvisoDoModoCorretor() {
	const perfil = useContext(PerfilDoHubContext)?.perfil
	if (perfil?.noModoCorretor !== true) return null
	return (
		// uma região com nome, e não `role="status"`: está em toda tela do modo, e o status da tela ficaria ambíguo
		<section className="dwhub-aviso-do-modo" aria-label="Aviso do modo corretor">
			<BriefcaseBusiness size={18} aria-hidden="true" />
			<span>Você está no modo corretor: as telas e a carteira são as de corretor.</span>
			<Botao variante="secundario" compacto icone={LayoutDashboard} aoClicar={() => trocarDeModo(false)}>
				Voltar ao modo gerente
			</Botao>
		</section>
	)
}
