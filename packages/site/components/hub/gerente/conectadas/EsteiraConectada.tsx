'use client'

import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { mesDoInstante, mesesDoSeletor, rotuloDoMes } from '@/lib/hub/desempenho'
import {
	abrirMais,
	COLUNAS_DA_ESTEIRA,
	COLUNAS_FECHADAS,
	caminhoDaEsteira,
	cartaoNaTela,
	type EsteiraLida,
	type FiltrosDaEsteira,
	lerEtapa,
	lerFiltrosDaEsteira,
	mudancaDaEtapa,
	noMesDaColuna,
} from '@/lib/hub/esteira'
import { motivoDaFalha } from '@/lib/hub/falhas'
import { type MudancaDeFiltros, opcoesDaLeitura } from '@/lib/hub/filtrosNaUrl'
import { ORIGENS_DA_FILA } from '@/lib/hub/leadsDoGerente'
import { useAgoraDoServidor } from '@/lib/hub/useAgora'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { useNovoLead } from '../../corretor/conectadas/useNovoLead'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { Esteira, type EsteiraProps, type MolduraDaEsteira } from '../Esteira'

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
): Pick<EsteiraProps, 'contratosNoMes' | 'meta' | 'parados' | 'colunas'> {
	return {
		contratosNoMes: lida.contratosNoMes,
		meta: lida.meta,
		parados: lida.parados,
		colunas: Object.fromEntries(
			COLUNAS_DA_ESTEIRA.map(c => {
				const { agora: pessoas, noMes, cartoes } = lida.colunas[c]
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
	const leitura = useLeitura<EsteiraLida>(caminhoDaEsteira(filtros), {
		manterAoTrocar: true,
		releSemDado: semRota,
	})
	if (leitura.estado === 'pronta' && leitura.dados !== ultima) setUltima(leitura.dados)
	const erro = leitura.estado === 'erro' ? leitura.erro : null
	const erroSemRota = motivoDaFalha(erro) === 'nao-encontrado'
	if (erro && erroSemRota !== semRota) setSemRota(erroSemRota)
	const novoLead = useNovoLead(leitura.recarregar, true)
	const trocarQuadro = (mudancas: MudancaDeFiltros) => trocar({ ...COLUNAS_FECHADAS, ...mudancas })
	const moldura: MolduraDaEsteira = {
		...molduraNaTela(filtros, agora, ultima?.corretores),
		iniciais,
		etapa: lerEtapa(consulta),
		aoTrocarEtapa: coluna => trocar(mudancaDaEtapa(coluna)),
		aoLimparTudo: () => trocarQuadro({ corretor: null, canal: null, mes: null }),
		aoTrocarMes: mes => trocarQuadro({ mes: mes === mesDoInstante(agora) ? null : mes }),
		aoTrocarFiltros: trocarQuadro,
		aoNovoLead: novoLead.abrir,
		sobreposicao: novoLead.dialogo,
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.estado === 'pronta' && leitura.recarregando}>
			{leitura.estado === 'pronta' ? (
				<Esteira
					{...moldura}
					{...quadroNaTela(leitura.dados, agora)}
					aoAbrirMais={coluna => trocar(abrirMais(coluna, filtros))}
					aoLimparFiltros={() => trocarQuadro({ corretor: null, canal: null })}
				/>
			) : (
				<Esteira
					{...moldura}
					erro={erroSemRota ? new Error('API sem a rota da esteira', { cause: erro }) : erro}
				/>
			)}
		</EsmaeceAoRecarregar>
	)
}
