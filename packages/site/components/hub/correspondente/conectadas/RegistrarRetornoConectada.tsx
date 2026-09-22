'use client'

import { Landmark } from 'lucide-react'
import { useState } from 'react'
import { chamarApi } from '@/lib/hub/api'
import { data, dataDigitada, diaMes } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { ETAPA_BANCARIA } from '../../etapas'
import type { TipoRetorno } from '../Processo'
import { RegistrarRetorno } from '../RegistrarRetorno'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'
import { useProcessoDoCorrespondente } from './processo'

const TIPOS: TipoRetorno[] = ['EXIGENCIA', 'APROVACAO', 'RECUSA', 'CONTRATO_EMITIDO']

/**
 * C05 ligada à API (`POST /processos-caixa/:id/retornos`). O "Criar pendência" da C02 chega aqui
 * com `?tipo=EXIGENCIA`: a pendência para o corretor é um retorno de exigência.
 */
export function RegistrarRetornoConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useProcessoDoCorrespondente(id)
	// Só renderiza no navegador (o guard de papel espera o perfil), então `window` existe aqui.
	const [tipo, setTipo] = useState<TipoRetorno>(() => {
		const daUrl = new URLSearchParams(window.location.search).get('tipo') as TipoRetorno | null
		return daUrl && TIPOS.includes(daUrl) ? daUrl : 'EXIGENCIA'
	})
	const [quando, setQuando] = useState(() => data(new Date()))
	const [descricao, setDescricao] = useState('')
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string>()
	const processo = `/dwhub/financiamentos/${id}`
	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Registrar retorno', icone: Landmark },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { processo: p } = leitura.dados
	async function registrar() {
		const recebidoEm = dataDigitada(quando)
		if (!recebidoEm) return setErro('Data do retorno inválida. Use dd/mm/aaaa.')
		setErro(undefined)
		setSalvando(true)
		try {
			await chamarApi(`/processos-caixa/${id}/retornos`, {
				metodo: 'POST',
				corpo: { tipo, descricao: descricao.trim(), recebidoEm },
			})
			window.location.href = processo
		} catch {
			setErro('Não foi possível registrar: o processo pode ter mudado de etapa. Recarregue e confira.')
			setSalvando(false)
		}
	}

	return (
		<RegistrarRetorno
			iniciais={iniciais}
			perfilHref={NAVBAR_DO_CORRESPONDENTE.perfilHref}
			perfilRotulo={NAVBAR_DO_CORRESPONDENTE.perfilRotulo}
			subtitulo={[
				p.cliente,
				p.protocolo && `processo ${p.protocolo}`,
				`${ETAPA_BANCARIA[p.etapa].rotulo.toLowerCase()} desde ${diaMes(p.naEtapaDesdeEm)}`,
			]
				.filter(Boolean)
				.join(' · ')}
			corretora={p.corretor}
			protocolo={p.protocolo ?? '—'}
			tipo={tipo}
			data={quando}
			descricao={descricao}
			aoEscolherTipo={setTipo}
			aoMudarData={setQuando}
			aoDescrever={setDescricao}
			salvando={salvando}
			erro={erro}
			aoRegistrar={registrar}
			aoCancelar={() => {
				window.location.href = processo
			}}
		/>
	)
}
