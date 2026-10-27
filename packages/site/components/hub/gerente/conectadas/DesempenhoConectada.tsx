'use client'

import { AnimatePresence } from 'motion/react'
import { useRef, useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import {
	caminhoDoDesempenho,
	type DesempenhoLido,
	mensagemDoErroDaMeta,
	mesAberto,
	mesDoInstante,
	mesesDoSeletor,
	progressoDaMeta,
	rotuloDoMes,
} from '@/lib/hub/desempenho'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { dinheiro } from '@/lib/hub/formatar'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { Desempenho } from '../Desempenho'
import { DialogoDeMeta } from '../DialogoDeMeta'
import { NAVBAR_DO_GERENTE } from '../navbar'

/** As recusas que dizem que a tela está velha. */
const RELER_NA_RECUSA = new Set([
	'META_ALTERADA_POR_OUTRO',
	'META_SEM_MUDANCA',
	'CORRETOR_INATIVO',
	'CORRETOR_NAO_ENCONTRADO',
])

const vendas = (n: number) => `${n} ${n === 1 ? 'venda' : 'vendas'}`
const semPercentual = (n: number) => (n > 0 ? ` · ${n} sem percentual` : '')

/**
 * O painel de metas e desempenho (task 73) ligado à API. O mês mora na URL (`?mes=AAAA-MM`); sem ele,
 * o corrente de Fortaleza. O dinheiro vem somado da API, e a tela só formata.
 */
export function DesempenhoConectada({ iniciais }: { iniciais: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const agora = new Date()
	const corrente = mesDoInstante(agora)
	const meses = mesesDoSeletor(corrente)
	const pedido = consulta.get('mes')
	const mes = pedido && meses.some(m => m.id === pedido) ? pedido : corrente
	const leitura = useLeitura<DesempenhoLido>(caminhoDoDesempenho(mes), { manterAoTrocar: true })
	const [aberto, setAberto] = useState<{ id: string; texto: string } | null>(null)
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	/** Dois cliques no mesmo tick passam pelo estado: a ref barra o segundo PUT (revisar-pr, seção 3). */
	const emVoo = useRef(false)

	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.DESEMPENHO}
				navbar={{ ...NAVBAR_DO_GERENTE, iniciais }}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { totais, corretores } = leitura.dados
	const corretorAberto = aberto ? corretores.find(c => c.id === aberto.id) : undefined
	// a lista velha à vista, com a nova a caminho, não age (revisar-pr, "lista velha com ação ligada")
	const podeDefinirMeta = mesAberto(mes, agora) && !leitura.recarregando

	async function salvar(quantidade: number | null) {
		if (!aberto || emVoo.current) return
		emVoo.current = true
		setSalvando(true)
		setErro(undefined)
		try {
			await chamarApi(`/metas/${aberto.id}/${mes}`, { metodo: 'PUT', corpo: { quantidade } })
			await leitura.recarregar()
			setAberto(null)
		} catch (e) {
			setErro(mensagemDoErroDaMeta(e))
			// outro Gerente mexeu na meta, ou o corretor saiu: relê, e o diálogo passa a comparar com o
			// que ficou gravado (o que saiu da equipe some da lista, e o diálogo com ele)
			if (e instanceof ErroDaApi && RELER_NA_RECUSA.has(e.codigo ?? '')) await leitura.recarregar()
		} finally {
			emVoo.current = false
			setSalvando(false)
		}
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Desempenho
				iniciais={iniciais}
				mes={{ id: mes, rotulo: rotuloDoMes(mes) }}
				meses={meses}
				aoTrocarMes={novo => trocar({ mes: novo === corrente ? null : novo })}
				vendas={{
					valor: String(totais.vendas),
					detalhe: totais.meta > 0 ? `meta da equipe: ${vendas(totais.meta)}` : 'nenhuma meta definida',
				}}
				vgv={{ valor: dinheiro(totais.vgv), detalhe: 'somado dos contratos assinados' }}
				comissao={{
					valor: dinheiro(totais.comissao),
					detalhe: `gravada na assinatura${semPercentual(totais.vendasSemComissao)}`,
				}}
				podeDefinirMeta={podeDefinirMeta}
				aoDefinirMeta={id => {
					const c = corretores.find(x => x.id === id)
					setErro(undefined)
					// o desativado só perde a meta: o diálogo abre vazio, no "Tirar a meta"
					const semTexto = !c?.ativo || c.meta === null
					setAberto({ id, texto: semTexto ? '' : String(c.meta) })
				}}
				corretores={corretores.map(c => {
					const progresso = progressoDaMeta(c.vendas, c.meta)
					return {
						id: c.id,
						nome: c.nome,
						ativo: c.ativo,
						recebeMeta: c.recebeMeta,
						progresso: progresso.texto,
						metaBatida: progresso.batida,
						temMeta: c.meta !== null,
						vgv: dinheiro(c.vgv),
						comissao: `${dinheiro(c.comissao)}${semPercentual(c.vendasSemComissao)}`,
					}
				})}
				sobreposicao={
					<AnimatePresence>
						{aberto && corretorAberto ? (
							<DialogoDeMeta
								key="meta"
								corretor={corretorAberto.nome}
								mes={rotuloDoMes(mes)}
								texto={aberto.texto}
								atual={corretorAberto.meta}
								salvando={salvando}
								erro={erro}
								aoMudarTexto={texto => setAberto({ ...aberto, texto })}
								aoCancelar={() => setAberto(null)}
								aoSalvar={salvar}
							/>
						) : null}
					</AnimatePresence>
				}
			/>
		</EsmaeceAoRecarregar>
	)
}
