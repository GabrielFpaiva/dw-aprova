'use client'

import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { chamarApi } from '@/lib/hub/api'
import { data, decimalDigitado, dinheiro } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { CadastrarSimulacao, type CampoDaSimulacao } from '../CadastrarSimulacao'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'
import { resumoDaSimulacao, useProcessoDoCorrespondente } from './processo'

type Valores = Record<CampoDaSimulacao, string>

const VAZIO: Valores = {
	valorUnidade: '',
	rendaConsiderada: '',
	entrada: '',
	subsidio: '',
	fgts: '',
	valorFinanciado: '',
	prazoMeses: '',
	parcelaEstimada: '',
}

const DINHEIRO: Exclude<CampoDaSimulacao, 'prazoMeses'>[] = [
	'valorUnidade',
	'rendaConsiderada',
	'entrada',
	'subsidio',
	'fgts',
	'valorFinanciado',
	'parcelaEstimada',
]

/** O que foi digitado como o `ValoresInput` da API; o primeiro campo inválido volta como erro. */
function paraApi(v: Valores): { corpo: Record<string, string | number> } | { erro: string } {
	const corpo: Record<string, string | number> = {}
	for (const campo of DINHEIRO) {
		const decimal = decimalDigitado(v[campo])
		if (decimal === null) return { erro: 'Preencha todos os valores em reais, como "R$ 342.000".' }
		corpo[campo] = decimal
	}
	const prazo = Number.parseInt(v.prazoMeses, 10)
	if (!Number.isInteger(prazo) || prazo <= 0) return { erro: 'O prazo é o número de meses, como "360".' }
	corpo.prazoMeses = prazo
	return { corpo }
}

/**
 * C04 ligada à API. O formulário abre com os valores da simulação vigente, quando há: a nova
 * costuma ser a anterior com um ou dois números trocados.
 */
export function CadastrarSimulacaoConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useProcessoDoCorrespondente(id)
	const [valores, setValores] = useState<Valores>(VAZIO)
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string>()
	const processo = `/dwhub/financiamentos/${id}`

	const vigente = leitura.estado === 'pronta' ? leitura.dados.simulacoes.find(s => s.vigente) : undefined
	useEffect(() => {
		if (!vigente) return
		const daVigente = { ...VAZIO, prazoMeses: String(vigente.prazoMeses) }
		for (const campo of DINHEIRO) daVigente[campo] = dinheiro(vigente[campo])
		setValores(atual => (atual === VAZIO ? daVigente : atual))
	}, [vigente])

	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Salvar simulação', icone: Check },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const l = leitura.dados
	async function salvar() {
		const pronto = paraApi(valores)
		if ('erro' in pronto) return setErro(pronto.erro)
		setErro(undefined)
		setSalvando(true)
		try {
			await chamarApi(`/processos-caixa/${id}/simulacoes`, { metodo: 'POST', corpo: pronto.corpo })
			window.location.href = processo
		} catch {
			setErro('Não foi possível salvar. Confira os valores e tente de novo.')
			setSalvando(false)
		}
	}

	return (
		<CadastrarSimulacao
			iniciais={iniciais}
			perfilHref={NAVBAR_DO_CORRESPONDENTE.perfilHref}
			perfilRotulo={NAVBAR_DO_CORRESPONDENTE.perfilRotulo}
			subtitulo={[
				l.processo.cliente,
				l.processo.unidade,
				l.processo.protocolo && `processo ${l.processo.protocolo}`,
			]
				.filter(Boolean)
				.join(' · ')}
			valores={valores}
			aoMudar={(campo, valor) => setValores(v => ({ ...v, [campo]: valor }))}
			anteriores={l.simulacoes.map(s => ({
				id: s.id,
				data: data(s.registradaEm),
				detalhe: resumoDaSimulacao(s),
				vigente: s.vigente,
			}))}
			salvando={salvando}
			erro={erro}
			aoSalvar={salvar}
			aoCancelar={() => {
				window.location.href = processo
			}}
		/>
	)
}
