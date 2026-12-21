'use client'

import { useRef, useState } from 'react'
import { ErroDaApi } from './api'
import {
	avisoDoForcar,
	conferirForcar,
	type DigitadoDoForcar,
	type DirecaoDoForcar,
	type EntidadeDoForcar,
	FORCAR_COM_TELA_VELHA,
	forcarEtapa,
	mensagemDoErroDoForcar,
} from './forcarEtapa'

const VAZIO: DigitadoDoForcar = { para: '', motivo: '', resultadoDoCredito: '' }

/**
 * O estado do "Avançar para…" e do "Voltar para…" da gerente (21/12): a direção aberta, o digitado, o envio e a
 * recusa da API. Fecha com a tela relida; a recusa de tela velha relê e deixa o erro no diálogo. Na lista (os leads
 * da A02), o id é o da linha, dado no `abrir`.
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
	const [digitado, setDigitado] = useState<DigitadoDoForcar>(VAZIO)
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	/** O `salvando` só chega na próxima renderização: o segundo clique no mesmo instante passaria. */
	const emVoo = useRef(false)

	const abrir = (qual: DirecaoDoForcar, daLinha?: string) => {
		setAlvo(daLinha ?? id)
		setDigitado(VAZIO)
		setErro(undefined)
		setDirecao(qual)
	}
	const fechar = () => {
		if (!emVoo.current) setDirecao(null)
	}
	const mudar = (novo: DigitadoDoForcar) => {
		setErro(undefined)
		setDigitado(novo)
	}

	async function salvar(temCredito: boolean) {
		if (!direcao || !alvo || emVoo.current) return
		const conferido = conferirForcar(entidade, alvo, digitado, temCredito)
		if ('erro' in conferido) return setErro(conferido.erro)
		emVoo.current = true
		setSalvando(true)
		setErro(undefined)
		try {
			const r = await forcarEtapa(conferido.corpo)
			await recarregar()
			setDirecao(null)
			avisar(avisoDoForcar(r.direcao, entidade, r.para))
		} catch (e) {
			const telaVelha = e instanceof ErroDaApi && e.codigo !== null && FORCAR_COM_TELA_VELHA.has(e.codigo)
			const relida = telaVelha ? await recarregar().catch(() => false) : true
			setErro(mensagemDoErroDoForcar(e, relida))
		} finally {
			emVoo.current = false
			setSalvando(false)
		}
	}

	return { direcao, alvo, digitado, salvando, erro, abrir, fechar, mudar, salvar }
}
