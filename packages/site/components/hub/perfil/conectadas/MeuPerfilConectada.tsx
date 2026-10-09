'use client'

import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mascararTelefone, somenteDigitos } from '@/lib/hub/cadastroDeCliente'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { mensagemAoSalvar } from '@/lib/hub/falhas'
import { type Perfil, usePerfil } from '@/lib/hub/perfil'
import { papelLegivel } from '@/lib/papeis'
import { EstadoDaTela } from '../../EstadoDaTela'
import { AREAS_DO_CORRESPONDENTE, AREAS_DO_CORRETOR, AREAS_DO_FINANCEIRO, type AreaHub } from '../../Navbar'
import { MeuPerfil } from '../MeuPerfil'

/** O que `GET /equipe/me` devolve (`MeuPerfilOutputSchema`, na API). A API de antes não traz `whatsapp`. */
interface PerfilLido {
	nome: string
	email: string
	papel: string
	whatsapp?: string | null
}

const AREAS: Partial<Record<Perfil['papel'], AreaHub[]>> = {
	CORRETOR: AREAS_DO_CORRETOR,
	CORRESPONDENTE: AREAS_DO_CORRESPONDENTE,
	FINANCEIRO: AREAS_DO_FINANCEIRO,
}

/**
 * Meu perfil ligado à API (task 92): lê `GET /equipe/me` e grava por `PATCH /equipe/me/whatsapp`. O campo
 * recomeça só quando chega uma leitura nova, como o rascunho da G04 — não a cada render, que apagaria o
 * que a pessoa digitou.
 */
export function MeuPerfilConectada({ iniciais }: { iniciais: string }) {
	const papel = usePerfil().perfil?.papel
	const leitura = useLeitura<PerfilLido>('/equipe/me')
	const [whatsapp, setWhatsapp] = useState('')
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()

	const lido = leitura.estado === 'pronta' ? leitura.dados : null
	const [semeadoCom, setSemeadoCom] = useState<PerfilLido | null>(null)
	if (lido && lido !== semeadoCom) {
		setSemeadoCom(lido)
		setWhatsapp(lido.whatsapp ? mascararTelefone(lido.whatsapp) : '')
	}

	const areas = papel ? AREAS[papel] : undefined
	if (!lido)
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.MEU_PERFIL}
				navbar={{ ativa: 'visao-geral', iniciais, areas }}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	async function salvar() {
		setSalvando(true)
		setErro(undefined)
		try {
			await chamarApi('/equipe/me/whatsapp', {
				metodo: 'PATCH',
				corpo: { whatsapp: somenteDigitos(whatsapp) },
			})
			await leitura.recarregar()
		} catch (e) {
			setErro(mensagemAoSalvar(e))
		} finally {
			setSalvando(false)
		}
	}

	return (
		<MeuPerfil
			iniciais={iniciais}
			areas={areas}
			nome={lido.nome}
			email={lido.email}
			papel={papelLegivel(lido.papel)}
			whatsapp={whatsapp}
			salvo={lido.whatsapp ?? null}
			salvando={salvando}
			erro={erro}
			aoMudarWhatsapp={valor => {
				setWhatsapp(valor)
				setErro(undefined)
			}}
			aoSalvar={salvar}
		/>
	)
}
