'use client'

import { useRef, useState } from 'react'
import { ErroDaApi } from './api'
import {
	type AvisadoDoForcar,
	avisoDoForcar,
	conferirForcar,
	type DigitadoDoForcar,
	type DirecaoDoForcar,
	digitadoVazio,
	type EntidadeDoForcar,
	FORCAR_COM_TELA_VELHA,
	forcarEtapa,
	mensagemDoErroDoForcar,
} from './forcarEtapa'

/** O que a tela mostrava ao abrir o diálogo (revisão da #441): a etapa vai no corpo, e a API recusa se ela mudou. */
export interface AberturaDoForcar {
	de: string
	/** O id da linha (os leads da A02); sem ele, o fixo da tela. */
	id?: string
	temCredito?: boolean
	pedemEnvio?: readonly string[]
	avisados: readonly AvisadoDoForcar[]
}

/**
 * O estado do "Avançar para…" e do "Voltar para…" da gerente (21/12): a direção aberta, o digitado, o envio e a
 * recusa da API. Fecha com a tela relida. A recusa de tela velha (`ETAPA_MUDOU` e as irmãs) relê e fecha o diálogo,
 * com o texto em `erroForaDoDialogo` (segunda revisão da #441): aberto, o diálogo mandava de novo o `de` velho e o
 * segundo clique dava 409 outra vez. As outras recusas ficam no diálogo, que ainda vale. Na lista (os leads da A02),
 * o id é o da linha, dado no `abrir`.
 */
export function useForcarEtapa(
	entidade: EntidadeDoForcar,
	id: string | null,
	/** A releitura que diz se releu (`recarregarComResultado`): a recusa de tela velha só diz "atualizada" se releu. */
	recarregar: () => Promise<boolean>,
	avisar: (texto: string) => void,
) {
	const [direcao, setDirecao] = useState<DirecaoDoForcar | null>(null)
	/** O id da entidade com o diálogo aberto: o fixo da tela, ou o da linha escolhida. */
	const [alvo, setAlvo] = useState<string | null>(id)
	const [digitado, setDigitado] = useState<DigitadoDoForcar>(digitadoVazio)
	const [tela, setTela] = useState<AberturaDoForcar | null>(null)
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	/** A recusa de tela velha, com o diálogo já fechado: a tela a mostra no `ErroFlutuante` até a próxima abertura. */
	const [erroForaDoDialogo, setErroForaDoDialogo] = useState<string | undefined>()
	/** O `salvando` só chega na próxima renderização: o segundo clique no mesmo instante passaria. */
	const emVoo = useRef(false)

	const abrir = (qual: DirecaoDoForcar, aberta: AberturaDoForcar) => {
		setAlvo(aberta.id ?? id)
		setTela(aberta)
		setDigitado(digitadoVazio())
		setErro(undefined)
		setErroForaDoDialogo(undefined)
		setDirecao(qual)
	}
	const fechar = () => {
		if (!emVoo.current) setDirecao(null)
	}
	const mudar = (novo: DigitadoDoForcar) => {
		setErro(undefined)
		setDigitado(novo)
	}

	/** O contexto da conferência, igual ao que o diálogo mostra: a etapa e a direção de quando abriu. */
	const contexto =
		direcao && tela
			? {
					de: tela.de,
					direcao,
					temCredito: tela.temCredito ?? false,
					pedemEnvio: tela.pedemEnvio ?? [],
					avisados: tela.avisados,
				}
			: null

	async function salvar() {
		if (!direcao || !alvo || !contexto || emVoo.current) return
		const conferido = conferirForcar(entidade, alvo, digitado, contexto)
		if ('erro' in conferido) return setErro(conferido.erro)
		emVoo.current = true
		setSalvando(true)
		setErro(undefined)
		try {
			const r = await forcarEtapa(conferido.corpo)
			await recarregar()
			setDirecao(null)
			avisar(avisoDoForcar(r.direcao, entidade, r.para, contexto.avisados))
		} catch (e) {
			const telaVelha = e instanceof ErroDaApi && e.codigo !== null && FORCAR_COM_TELA_VELHA.has(e.codigo)
			const relida = telaVelha ? await recarregar().catch(() => false) : true
			if (!telaVelha) return setErro(mensagemDoErroDoForcar(e, relida))
			setDirecao(null)
			setErroForaDoDialogo(mensagemDoErroDoForcar(e, relida))
		} finally {
			emVoo.current = false
			setSalvando(false)
		}
	}

	const limparErroForaDoDialogo = () => setErroForaDoDialogo(undefined)

	return {
		direcao,
		alvo,
		contexto,
		digitado,
		salvando,
		erro,
		erroForaDoDialogo,
		limparErroForaDoDialogo,
		abrir,
		fechar,
		mudar,
		salvar,
	}
}
