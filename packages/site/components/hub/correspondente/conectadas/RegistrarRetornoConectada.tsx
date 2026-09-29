'use client'

import { Landmark } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { chamarApi } from '@/lib/hub/api'
import { avisoDoRetorno } from '@/lib/hub/avisosDeSucesso'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { data, dataDigitada, diaMes } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import {
	CONFORMIDADE_ESPERA_O_CORRETOR,
	corpoDoRetorno,
	correcaoComOCorretor,
	mensagemDoErroDoRetorno,
} from '@/lib/hub/retornoDoProcesso'
import { useAvisar } from '../../AvisoDoHub'
import { EstadoDaTela } from '../../EstadoDaTela'
import { ETAPA_BANCARIA } from '../../etapas'
import type { TipoRetorno } from '../Processo'
import { RegistrarRetorno } from '../RegistrarRetorno'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'
import { useProcessoDoCorrespondente } from './processo'

const TIPOS: TipoRetorno[] = ['CONFORMIDADE', 'INCONFORMIDADE']

/**
 * C05 ligada à API (`POST /processos-caixa/:id/retornos`): registra se os documentos estão em
 * conformidade. O "Pedir correção ao corretor" da C02 chega aqui com
 * `?tipo=INCONFORMIDADE&corretor=1`: a pendência do corretor é a inconformidade passada a ele.
 */
export function RegistrarRetornoConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useProcessoDoCorrespondente(id)
	// Pelo router, e não por `window.location`: vindo da C02 sem recarregar, a tela nova renderiza
	// antes de o endereço mudar, e `window.location.search` ainda seria o da C02.
	const daUrl = useSearchParams()
	const [tipoEscolhido, setTipo] = useState<TipoRetorno>(() => {
		const pedido = daUrl.get('tipo') as TipoRetorno | null
		return pedido && TIPOS.includes(pedido) ? pedido : 'CONFORMIDADE'
	})
	const [paraOCorretor, setParaOCorretor] = useState(() => daUrl.get('corretor') === '1')
	const [quando, setQuando] = useState(() => data(new Date()))
	const [descricao, setDescricao] = useState('')
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string>()
	const avisar = useAvisar()
	const processo = `/dwhub/financiamentos/${id}`
	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Registrar conformidade', icone: Landmark },
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.C05}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { processo: p } = leitura.dados
	// Com a correção do corretor aberta, a API recusa a conformidade: só outra inconformidade cabe.
	const conformidadeBloqueada = correcaoComOCorretor(leitura.dados.acoes)
		? CONFORMIDADE_ESPERA_O_CORRETOR
		: undefined
	const tipo = conformidadeBloqueada ? 'INCONFORMIDADE' : tipoEscolhido
	async function registrar() {
		const recebidoEm = dataDigitada(quando)
		if (!recebidoEm) return setErro('Data inválida. Use dd/mm/aaaa.')
		const corpo = corpoDoRetorno({ tipo, paraOCorretor, descricao, recebidoEm })
		if (!corpo) return setErro('Descreva o que não está em conformidade.')
		setErro(undefined)
		setSalvando(true)
		try {
			await chamarApi(`/processos-caixa/${id}/retornos`, {
				metodo: 'POST',
				corpo,
			})
			// a C02 é a mesma leitura desta tela: relida, ela já abre com o retorno na lista
			await leitura.recarregar()
			navegar(processo)
			avisar(avisoDoRetorno({ tipo, paraOCorretor: corpo.abrePendencia }))
		} catch (e) {
			setErro(mensagemDoErroDoRetorno(e))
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
			corretor={p.corretor}
			protocolo={p.protocolo ?? '—'}
			tipo={tipo}
			conformidadeBloqueada={conformidadeBloqueada}
			paraOCorretor={paraOCorretor}
			aoEscolherParaOCorretor={setParaOCorretor}
			data={quando}
			descricao={descricao}
			aoEscolherTipo={setTipo}
			aoMudarData={setQuando}
			aoDescrever={setDescricao}
			salvando={salvando}
			erro={erro}
			aoRegistrar={registrar}
			aoCancelar={() => navegar(processo)}
		/>
	)
}
