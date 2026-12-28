'use client'

import { AnimatePresence } from 'motion/react'
import { useCallback, useRef, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mesDoInstante, mesesDoSeletor, rotuloDoMes } from '@/lib/hub/desempenho'
import { caminhoDaDuda, type DudaLida, lerMesDaDuda } from '@/lib/hub/duda'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { mensagemAoSalvar, motivoDaFalha } from '@/lib/hub/falhas'
import { useAcao } from '@/lib/hub/useAcao'
import { useAgoraDoServidor } from '@/lib/hub/useAgora'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { Cabecalho } from '../../Cabecalho'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { AbasDeLeads } from '../AbasDeLeads'
import { DialogoDeDesligar, Duda } from '../Duda'
import { NAVBAR_DO_GERENTE } from '../navbar'

const CHAVE = 'chave'

/** A aba Duda (task 130.5) ligada à API. O mês mora na URL. */
export function DudaConectada({ iniciais }: { iniciais: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const [relogio, setRelogio] = useState<string>()
	const agora = useAgoraDoServidor(relogio, 30_000)
	const mesNaUrl = lerMesDaDuda(consulta, agora)
	// 404 é a API de antes, ainda sem a rota: passa sozinho, e a tela segue tentando
	const [semRota, setSemRota] = useState(false)
	const leitura = useLeitura<DudaLida>(caminhoDaDuda(mesNaUrl), {
		manterAoTrocar: true,
		releSemDado: semRota,
	})
	if (leitura.estado === 'pronta' && leitura.dados.agora !== relogio) setRelogio(leitura.dados.agora)
	const erro = leitura.estado === 'erro' ? leitura.erro : undefined
	const erroSemRota = motivoDaFalha(erro) === 'nao-encontrado'
	if (erro && erroSemRota !== semRota) setSemRota(erroSemRota)

	const acao = useAcao(mensagemAoSalvar)
	const [desligando, setDesligando] = useState(false)
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const limparAviso = useCallback(() => setAviso(null), [])
	const espera = useRef<HTMLHeadingElement>(null)

	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				erro={erroSemRota ? new Error('API sem a rota da Duda', { cause: erro }) : erro}
				forma={ESQUELETO_DA_TELA.DUDA}
				cabecalho={
					<Cabecalho titulo="Leads">
						<AbasDeLeads ativa="duda" />
					</Cabecalho>
				}
				navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads', iniciais }}
			/>
		)

	const { dados } = leitura
	const mudarChave = async (ligada: boolean) => {
		const mudou = await acao.executar(CHAVE, async () => {
			await chamarApi('/atendimento/duda/chave', { metodo: 'PUT', corpo: { ligada } })
			// o que a API confirmou vale já: a releitura pode falhar, e esperar por ela engoliria o próximo toque
			await leitura.atualizarCache(d => d && { ...d, ligada })
			void leitura.recarregar()
		})
		if (!mudou) return
		setDesligando(false)
		setAviso({ texto: ligada ? 'Duda ligada no Direct' : 'Duda desligada no Direct', chave: Date.now() })
	}
	const resolver = async (id: string) => {
		const nome = dados.esperando.find(p => p.id === id)?.nome
		const resolveu = await acao.executar(id, async () => {
			await chamarApi(`/atendimento/conversas/${id}/resolver`, { metodo: 'POST' })
			// a linha some com o foco no botão dela, que cairia no `body`
			espera.current?.focus({ preventScroll: true })
			await leitura.atualizarCache(d => d && { ...d, esperando: d.esperando.filter(p => p.id !== id) })
			void leitura.recarregar()
		})
		if (resolveu) setAviso({ texto: `${nome} saiu da lista`, chave: Date.now() })
	}
	const corrente = mesDoInstante(agora)
	const mes = mesNaUrl ?? corrente

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Duda
				iniciais={iniciais}
				dados={dados}
				agora={agora}
				mes={{ id: mes, rotulo: rotuloDoMes(mes) }}
				meses={mesesDoSeletor(corrente).filter(m => m.id <= corrente)}
				aoTrocarMes={novo => trocar({ mes: novo === corrente ? null : novo })}
				mudandoChave={acao.ocupada === CHAVE}
				aoMudarChave={() => {
					acao.limparErro()
					if (dados.ligada) setDesligando(true)
					else void mudarChave(true)
				}}
				aoResolver={resolver}
				resolvendo={acao.ocupada === CHAVE ? null : acao.ocupada}
				refDaEspera={espera}
				sobreposicao={
					<AnimatePresence>
						{desligando ? (
							<DialogoDeDesligar
								desligando={acao.ocupada === CHAVE}
								erro={acao.erro}
								aoCancelar={() => {
									acao.limparErro()
									setDesligando(false)
								}}
								aoDesligar={() => void mudarChave(false)}
							/>
						) : null}
					</AnimatePresence>
				}
			/>
			<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={limparAviso} />
			<ErroFlutuante texto={desligando ? undefined : acao.erro} />
		</EsmaeceAoRecarregar>
	)
}
