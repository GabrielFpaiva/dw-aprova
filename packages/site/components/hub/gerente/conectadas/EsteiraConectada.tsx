'use client'

import { AnimatePresence } from 'motion/react'
import { useCallback, useMemo, useState } from 'react'
import { INTERVALO_DAS_LISTAS_DE_CHEGADA_MS, useLeitura } from '@/lib/hub/api'
import { mesDoInstante, mesesDoSeletor, rotuloDoMes } from '@/lib/hub/desempenho'
import { temParaQuemEnviar } from '@/lib/hub/envioDoLead'
import {
	abrirMais,
	COLUNAS_DA_ESTEIRA,
	COLUNAS_FECHADAS,
	caminhoDaEsteira,
	cartaoNaTela,
	type EsteiraLida,
	type FiltrosDaEsteira,
	leadsParaEnviar,
	lerEtapa,
	lerFiltrosDaEsteira,
	mudancaDaEtapa,
	noMesDaColuna,
	trafegoDaEsteira,
} from '@/lib/hub/esteira'
import { motivoDaFalha } from '@/lib/hub/falhas'
import { type MudancaDeFiltros, opcoesDaLeitura } from '@/lib/hub/filtrosNaUrl'
import { ORIGENS_DA_FILA } from '@/lib/hub/leadsDoGerente'
import { useAgoraDoServidor } from '@/lib/hub/useAgora'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { useNovoLead } from '../../corretor/conectadas/useNovoLead'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { DialogoDeEnvio } from '../DialogoDeEnvio'
import { Esteira, type EsteiraProps, type MolduraDaEsteira } from '../Esteira'
import { useEnvioDoLead } from './useEnvioDoLead'

/** O mês e os filtros à vista são os da URL, mesmo com o quadro anterior na tela ou sem leitura. */
export function molduraNaTela(
	filtros: FiltrosDaEsteira,
	agora: Date,
	corretores: EsteiraLida['corretores'] | undefined,
): Pick<MolduraDaEsteira, 'mes' | 'meses' | 'filtros' | 'filtroAtivo'> {
	const corrente = mesDoInstante(agora)
	const mes = filtros.mes ?? corrente
	return {
		mes: { id: mes, rotulo: rotuloDoMes(mes) },
		// a API recusa mês no futuro, que o seletor de Desempenho oferece para a meta
		meses: mesesDoSeletor(corrente).filter(m => m.id <= corrente),
		filtros: {
			corretor: { escolhido: filtros.corretor, opcoes: opcoesDaLeitura(corretores) },
			canal: { escolhido: filtros.canal, opcoes: ORIGENS_DA_FILA },
		},
		filtroAtivo: filtros.corretor !== null || filtros.canal !== null || mes !== corrente,
	}
}

/** A leitura, já escrita. */
export function quadroNaTela(
	lida: EsteiraLida,
	agora: Date,
): Pick<EsteiraProps, 'dudaRespondeEm' | 'contratosNoMes' | 'meta' | 'parados' | 'trafego' | 'colunas'> {
	return {
		dudaRespondeEm: lida.dudaRespondeEm ?? null,
		contratosNoMes: lida.contratosNoMes,
		meta: lida.meta,
		parados: lida.parados,
		trafego: trafegoDaEsteira(lida.trafego),
		colunas: Object.fromEntries(
			COLUNAS_DA_ESTEIRA.map(c => {
				const { agora: pessoas, noMes, cartoes } = lida.colunas[c] ?? { agora: 0, noMes: 0, cartoes: [] }
				return [
					c,
					{
						agora: pessoas,
						noMes: noMesDaColuna(c, noMes),
						cartoes: cartoes.map(cartao => cartaoNaTela(cartao, agora)),
					},
				]
			}),
		) as EsteiraProps['colunas'],
	}
}

/** Onde o foco cai depois do envio, que tira o botão: a coluna à vista ou, com o quadro vazio pelo filtro, o título. */
const focoDepoisDoEnvio = () =>
	document.querySelector<HTMLElement>('.dwhub-esteira-coluna[data-escolhida]') ??
	document.querySelector<HTMLElement>('.dwhub-tela-conteudo h1')

/**
 * A esteira de leads (task 130.1) ligada à API. O mês, os filtros e as colunas abertas moram na URL: a releitura de
 * 30 s pede o mesmo caminho, e o que a Gerente abriu continua aberto.
 */
export function EsteiraConectada({ iniciais }: { iniciais: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	// a última leitura: o relógio do servidor e a equipe servem também enquanto a próxima corre ou falha
	const [ultima, setUltima] = useState<EsteiraLida>()
	const agora = useAgoraDoServidor(ultima?.agora, 60_000)
	const filtros = lerFiltrosDaEsteira(consulta, agora)
	// 404 aqui é a API de antes, ainda sem a rota: passa sozinho, e a tela segue tentando
	const [semRota, setSemRota] = useState(false)
	const [envioAberto, setEnvioAberto] = useState(false)
	const leitura = useLeitura<EsteiraLida>(caminhoDaEsteira(filtros), {
		manterAoTrocar: true,
		releSemDado: semRota,
		// com o diálogo do envio aberto, na volta da Lista: a distribuição pode levar o lead nesse meio tempo
		intervalo: envioAberto ? INTERVALO_DAS_LISTAS_DE_CHEGADA_MS : undefined,
	})
	if (leitura.estado === 'pronta' && leitura.dados !== ultima) setUltima(leitura.dados)
	const erro = leitura.estado === 'erro' ? leitura.erro : null
	const erroSemRota = motivoDaFalha(erro) === 'nao-encontrado'
	if (erro && erroSemRota !== semRota) setSemRota(erroSemRota)
	const novoLead = useNovoLead(leitura.recarregar, true)

	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const [erroNaTela, setErroNaTela] = useState<string>()
	const limparAviso = useCallback(() => setAviso(null), [])
	const dados = leitura.estado === 'pronta' ? leitura.dados : undefined
	const { corretor, canal } = filtros
	const { doCaminhoAnterior } = leitura
	const lida = useMemo(() => {
		if (!dados) return undefined
		const leads = leadsParaEnviar(dados, { corretor, canal })
		// o quadro do filtro anterior não diz se o lead saiu da fila
		return { ...leads, inteira: leads.inteira && !doCaminhoAnterior }
	}, [dados, corretor, canal, doCaminhoAnterior])
	const envio = useEnvioDoLead({
		lida,
		agora,
		recarregar: leitura.recarregar,
		avisar: texto => setAviso({ texto, chave: Date.now() }),
		falhar: setErroNaTela,
	})
	if (!!envio.dialogo !== envioAberto) setEnvioAberto(!!envio.dialogo)
	const abrirEnvio = (id: string) => {
		const linha = lida?.linhas.find(l => l.id === id)
		if (!linha || doCaminhoAnterior) return
		setErroNaTela(undefined)
		envio.abrir(linha)
	}

	const trocarQuadro = (mudancas: MudancaDeFiltros) => {
		setErroNaTela(undefined)
		trocar({ ...COLUNAS_FECHADAS, ...mudancas })
	}
	const moldura: MolduraDaEsteira = {
		...molduraNaTela(filtros, agora, ultima?.corretores),
		iniciais,
		etapa: lerEtapa(consulta, Boolean(ultima?.trafego)),
		aoTrocarEtapa: coluna => {
			setErroNaTela(undefined)
			trocar(mudancaDaEtapa(coluna))
		},
		aoLimparTudo: () => trocarQuadro({ corretor: null, canal: null, mes: null }),
		aoTrocarMes: mes => trocarQuadro({ mes: mes === mesDoInstante(agora) ? null : mes }),
		aoTrocarFiltros: trocarQuadro,
		aoNovoLead: () => {
			setErroNaTela(undefined)
			novoLead.abrir()
		},
		sobreposicao: (
			<>
				{novoLead.dialogo}
				<AnimatePresence>
					{envio.dialogo ? <DialogoDeEnvio {...envio.dialogo} focoDeRetorno={focoDepoisDoEnvio} /> : null}
				</AnimatePresence>
			</>
		),
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.estado === 'pronta' && leitura.recarregando}>
			{leitura.estado === 'pronta' ? (
				<Esteira
					{...moldura}
					{...quadroNaTela(leitura.dados, agora)}
					aoAbrirMais={coluna => {
						setErroNaTela(undefined)
						trocar(abrirMais(coluna, filtros))
					}}
					aoLimparFiltros={() => trocarQuadro({ corretor: null, canal: null })}
					aoEnviar={lida && temParaQuemEnviar(lida.paraEnviar, lida.voce) ? abrirEnvio : undefined}
				/>
			) : (
				<Esteira
					{...moldura}
					erro={erroSemRota ? new Error('API sem a rota da esteira', { cause: erro }) : erro}
				/>
			)}
			<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={limparAviso} />
			<ErroFlutuante texto={erroNaTela} />
		</EsmaeceAoRecarregar>
	)
}
