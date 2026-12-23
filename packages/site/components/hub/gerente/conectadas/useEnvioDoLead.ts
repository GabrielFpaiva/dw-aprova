'use client'

import { useEffect, useRef, useState } from 'react'
import { chamarApi } from '@/lib/hub/api'
import { comecarAtividade } from '@/lib/hub/atividade'
import {
	avisoDaDistribuicao,
	avisoDoEnvio,
	avisoDoEnvioASi,
	type CorretorParaEnviar,
	corretoresDoEnvio,
	type EnvioNaLinha,
	envioComLinhaAtual,
	envioComLinhaVelha,
	linhaDoEnvioAberto,
	mensagemDoEnvio,
	semResultadoDaBusca,
	type VoceNoEnvio,
} from '@/lib/hub/envioDoLead'
import type { DialogoDeEnvioProps } from '../DialogoDeEnvio'

/** O que o envio de um lead lê da linha dele. */
export interface LinhaDoEnvio {
	id: string
	cliente: string
	corretor: string | null
	corretorId?: string | null
	podeEnviar?: boolean
	envio?: EnvioNaLinha | null
}

/**
 * O "Enviar lead" aberto: o lead, a busca e o corretor escolhido. A linha do lead guardada ao abrir segura
 * o diálogo quando o lead sai só da lista filtrada, e não da fila (review da #192).
 */
interface EnvioAberto<L> {
	leadId: string
	linha: L
	busca: string
	escolhido: string | null
	erro?: string
}

/** O envio de um lead (task 63): o diálogo, o POST e o fechamento quando o lead muda na fila. */
export function useEnvioDoLead<L extends LinhaDoEnvio>({
	lida,
	agora,
	recarregar,
	avisar,
	falhar,
}: {
	/**
	 * `undefined` enquanto não há leitura pronta. `linhas` e cada linha são os mesmos objetos entre renders (monte-as num
	 * `useMemo` da leitura): linha nova a cada render é um laço com o diálogo aberto.
	 */
	lida:
		| { linhas: readonly L[]; inteira: boolean; paraEnviar: CorretorParaEnviar[]; voce: VoceNoEnvio | null }
		| undefined
	agora: Date
	recarregar: () => Promise<unknown>
	avisar: (texto: string) => void
	falhar: (texto: string) => void
}): {
	abrir: (linha: L) => void
	/** As props do diálogo, ou `undefined` com ele fechado. */
	dialogo: DialogoDeEnvioProps | undefined
	/** O id do lead sendo enviado. */
	enviando: string | null
} {
	const [envio, setEnvio] = useState<EnvioAberto<L> | null>(null)
	const [enviando, setEnviando] = useState(false)
	const emAndamento = useRef(false)

	/**
	 * O diálogo só vale com o lead ainda na fila e sem envio aguardando: relida a lista (por outro Gerente,
	 * pelo intervalo), um lead que saiu dela ou ganhou envio fecha o diálogo com o aviso, em vez de oferecer
	 * um "Enviar" que dá 409 — e em vez de o diálogo voltar sozinho quando o lead voltar a poder. A lista
	 * filtrada não é a fila (review da #192): o lead que só saiu dela fica no diálogo (`linhaDoEnvioAberto`).
	 */
	const doEnvio = envio && lida ? linhaDoEnvioAberto(envio, lida.linhas, lida.inteira, agora) : null
	/**
	 * A linha guardada é a última vista (segundo review da #192): cada releitura com o lead ainda listado a
	 * troca pela relida. Sem isto, o lead que ganhou corretor e depois saiu da lista filtrada deixava o
	 * diálogo dizendo "sem corretor".
	 */
	const lidos = lida?.linhas
	useEffect(() => {
		if (lidos) setEnvio(atual => (atual ? envioComLinhaAtual(atual, lidos) : atual))
	}, [lidos])
	const fechaSozinho = !!envio && !!lida && !doEnvio && !enviando
	// biome-ignore lint/correctness/useExhaustiveDependencies: `falhar` é nova a cada render; o aviso sai uma vez, quando o diálogo deixa de valer
	useEffect(() => {
		if (!fechaSozinho) return
		setEnvio(null)
		falhar('Este lead mudou: saiu da fila ou já foi enviado a um corretor.')
	}, [fechaSozinho])

	/**
	 * Enviou: relê a A02 e só então fecha, com o aviso (fechado antes, a linha velha ficava com "Enviar" por
	 * uma ida à API). Recusa de linha velha (o responsável que mudou e o já responsável entre elas) relê, fecha
	 * e deixa o erro sobre a lista; o resto (corretor inativo) relê e fica no diálogo, para escolher outro.
	 */
	const confirmarEnvio = async () => {
		if (!lida || !envio?.escolhido || !doEnvio || emAndamento.current) return
		const aSi = lida.voce !== null && envio.escolhido === lida.voce.id
		const corretor = lida.paraEnviar.find(c => c.id === envio.escolhido)
		emAndamento.current = true
		setEnviando(true)
		const terminar = comecarAtividade()
		try {
			await chamarApi(`/leads/${envio.leadId}/envios`, {
				metodo: 'POST',
				/**
				 * O responsável que o diálogo mostra (`null`: "sem corretor"): a API recusa o envio se ele mudou
				 * (segundo review da #192). A linha da API de antes da task 63 não o traz: aí não vai.
				 */
				corpo: {
					corretorId: envio.escolhido,
					...(doEnvio.corretorId !== undefined && { responsavelEsperadoId: doEnvio.corretorId }),
				},
			})
			await recarregar()
			setEnvio(null)
			avisar(aSi ? avisoDoEnvioASi(1) : avisoDoEnvio(corretor?.nome ?? 'o corretor'))
		} catch (falha) {
			const texto = mensagemDoEnvio(falha, aSi)
			await recarregar()
			if (envioComLinhaVelha(falha)) {
				setEnvio(null)
				falhar(texto)
			} else {
				setEnvio(atual => (atual ? { ...atual, erro: texto } : atual))
			}
		} finally {
			terminar()
			emAndamento.current = false
			setEnviando(false)
		}
	}

	let dialogo: DialogoDeEnvioProps | undefined
	if (lida && envio && doEnvio) {
		// "Você" é opção quando não é a responsável: só então os textos largam "corretor"
		const voceNoEnvio = lida.voce !== null && lida.voce.id !== (doEnvio.corretorId ?? null)
		dialogo = {
			titulo: doEnvio.corretorId ? 'Redistribuir lead' : 'Enviar lead',
			subtitulo: doEnvio.corretor
				? `${doEnvio.cliente} · hoje com ${doEnvio.corretor}`
				: `${doEnvio.cliente} · sem corretor`,
			busca: envio.busca,
			opcoes: corretoresDoEnvio(lida.paraEnviar, lida.voce, envio.busca, doEnvio.corretorId ?? null),
			escolhido: envio.escolhido,
			semOpcoes: envio.busca.trim()
				? semResultadoDaBusca(voceNoEnvio)
				: 'Ninguém mais na equipe pode receber o lead.',
			enviando,
			erro: envio.erro,
			aviso: avisoDaDistribuicao(doEnvio.envio, agora),
			aoBuscar: busca =>
				setEnvio(atual => (atual ? { ...atual, busca, escolhido: null, erro: undefined } : atual)),
			aoEscolher: id => setEnvio(atual => (atual ? { ...atual, escolhido: id, erro: undefined } : atual)),
			aoCancelar: () => setEnvio(null),
			aoConfirmar: confirmarEnvio,
		}
	}

	return {
		abrir: linha => setEnvio({ leadId: linha.id, linha, busca: '', escolhido: null }),
		dialogo,
		enviando: enviando && envio ? envio.leadId : null,
	}
}
