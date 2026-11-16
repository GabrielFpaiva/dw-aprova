'use client'

import { useState } from 'react'
import { alertaDo, TIPOS_DA_G04, type TipoDaG04, tipoNaG04Do } from '@/lib/hub/alertas'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mensagemAoSalvar } from '@/lib/hub/falhas'
import { usePerfil } from '@/lib/hub/perfil'
import { EsqueletoDePainel } from '../../Esqueleto'
import { type Frequencia, type LinhaDeAlerta, PreferenciasDeAlertas } from '../Alertas'

/** O que `GET /notificacoes/preferencias` devolve (`PreferenciasSchema`, na API). */
interface Preferencias {
	emailPorTipo: Record<string, boolean>
	frequencia: Frequencia
}

/**
 * A seção Preferências do Meu perfil (task 124; antes a G04, em `/dwhub/alertas`) ligada à API. Carrega e falha
 * sozinha: a leitura dos alertas não segura nem derruba o resto do perfil. As linhas seguem a ordem do pen (`TIPOS_DA_G04`), filtradas ao que o `GET`
 * trouxe; um tipo que a API tem e o site ainda não conhece entra no fim, com o código de título,
 * para não sumir. O `PUT` manda o mapa inteiro que o `GET` trouxe: a API exige todas as chaves.
 */
export function AlertasConectada() {
	const papel = usePerfil().perfil?.papel
	const leitura = useLeitura<Preferencias>('/notificacoes/preferencias')
	const [rascunho, setRascunho] = useState<Preferencias | null>(null)
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()

	/**
	 * O rascunho recomeça só quando chega uma leitura nova — não a cada render, que apagaria o que o
	 * usuário mudou. Na renderização, e não num efeito, que piscava um quadro de esqueleto com a
	 * leitura já no cache (anexo B, P2 da frente A8).
	 */
	const lidas = leitura.estado === 'pronta' ? leitura.dados : null
	const [semeadoCom, setSemeadoCom] = useState<Preferencias | null>(null)
	if (lidas && lidas !== semeadoCom) {
		setSemeadoCom(lidas)
		setRascunho(lidas)
	}

	if (leitura.estado !== 'pronta' || !rascunho)
		return (
			<section className="dwhub-perfil-preferencias" aria-label="Preferências">
				{leitura.estado === 'erro' ? (
					<p className="dwhub-erro" role="alert">
						Não foi possível carregar os alertas por e-mail.
					</p>
				) : (
					<EsqueletoDePainel linhas={3} />
				)}
			</section>
		)

	/** O tipo que o papel nunca recebe não vira linha (review da #189); o `PUT` segue com o mapa inteiro. */
	const chaves = Object.keys(rascunho.emailPorTipo).filter(tipo => tipoNaG04Do(tipo, papel))
	const conhecidas = TIPOS_DA_G04.filter(tipo => chaves.includes(tipo))
	const desconhecidas = chaves.filter(chave => !(TIPOS_DA_G04 as readonly string[]).includes(chave))
	const linhas: LinhaDeAlerta[] = [
		...conhecidas.map(tipo => ({
			tipo,
			...alertaDo(tipo as TipoDaG04, papel),
			ligado: rascunho.emailPorTipo[tipo] ?? true,
		})),
		...desconhecidas.map(tipo => ({
			tipo,
			titulo: tipo,
			detalhe: '',
			ligado: rascunho.emailPorTipo[tipo] ?? true,
		})),
	]

	async function salvar() {
		if (!rascunho) return
		setSalvando(true)
		setErro(undefined)
		try {
			await chamarApi('/notificacoes/preferencias', { metodo: 'PUT', corpo: rascunho })
			leitura.recarregar()
		} catch (e) {
			setErro(mensagemAoSalvar(e))
		} finally {
			setSalvando(false)
		}
	}

	return (
		<PreferenciasDeAlertas
			linhas={linhas}
			frequencia={rascunho.frequencia}
			salvando={salvando}
			erro={erro}
			aoAlternar={tipo =>
				setRascunho(r =>
					r ? { ...r, emailPorTipo: { ...r.emailPorTipo, [tipo]: !r.emailPorTipo[tipo] } } : r,
				)
			}
			aoEscolherFrequencia={frequencia => setRascunho(r => (r ? { ...r, frequencia } : r))}
			aoSalvar={salvar}
		/>
	)
}
