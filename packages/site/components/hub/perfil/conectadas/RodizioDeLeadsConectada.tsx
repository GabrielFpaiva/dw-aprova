'use client'

import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mensagemAoSalvar } from '@/lib/hub/falhas'
import { RodizioDeLeads } from '../RodizioDeLeads'

/** O que `GET /esteira` devolve (`VerEsteiraOutputSchema`, na API). */
interface EsteiraLida {
	ligada: boolean
	regras: { prazoDoAceiteMinutos: number; abreAs: number; fechaAs: number }
	eu: { id: string; nome: string; recebeLeads: boolean } | null
	equipe: { id: string; nome: string; recebeLeads: boolean }[]
}

/**
 * O rodízio de leads ligado à API: lê `GET /esteira`, a chave de cada um vai por `PUT /esteira/rodizio/:id` e o botão
 * da gerente por `PUT /esteira`. A leitura falhada some com o bloco, sem derrubar o perfil.
 */
export function RodizioDeLeadsConectada({ gerente }: { gerente: boolean }) {
	const leitura = useLeitura<EsteiraLida>('/esteira')
	const [salvando, setSalvando] = useState<string | null>(null)
	const [erro, setErro] = useState<string | undefined>()
	if (leitura.estado !== 'pronta') return null
	const d = leitura.dados

	async function salvar(chave: string, caminho: string, corpo: unknown) {
		setSalvando(chave)
		setErro(undefined)
		try {
			await chamarApi(caminho, { metodo: 'PUT', corpo })
			await leitura.recarregar()
		} catch (e) {
			setErro(mensagemAoSalvar(e))
		} finally {
			setSalvando(null)
		}
	}

	return (
		<RodizioDeLeads
			ligada={d.ligada}
			prazoDoAceiteMinutos={d.regras.prazoDoAceiteMinutos}
			abreAs={d.regras.abreAs}
			fechaAs={d.regras.fechaAs}
			eu={d.eu}
			gerente={gerente ? { equipe: d.equipe } : undefined}
			salvando={salvando}
			erro={erro}
			aoAlternarEsteira={() => salvar('esteira', '/esteira', { ligada: !d.ligada })}
			aoAlternarPessoa={(id, recebeLeads) => salvar(id, `/esteira/rodizio/${id}`, { recebeLeads })}
		/>
	)
}
