import { useNavigate, useRouter } from '@tanstack/react-router'
import { type JSX, useEffect, useState } from 'react'
import { ErroDaApi, mensagemDoErro } from '../api/erros'
import type { Contexto } from '../contexto'
import { fluxo, useFluxo } from '../entrada/fluxo'
import { destinoDaIdentificacao, reacaoAoErroDaEntrada } from '../entrada/reacoes'
import { useAcaoUnica } from '../lib/acaoUnica'
import { WHATSAPP_DA_DW } from '../lib/contato'
import { cpfValido, emailValido, limparEmail } from '../lib/mascaras'
import { Abertura } from '../telas/Abertura'
import { Codigo } from '../telas/Codigo'
import { Consentimento } from '../telas/Consentimento'
import { Cpf } from '../telas/Cpf'
import { Email } from '../telas/Email'
import { FaleComADw } from '../telas/FaleComADw'

/**
 * As rotas da entrada ligam as telas puras à API. Toda ação que chama a API passa pelo `useAcaoUnica` (trava síncrona:
 * dois toques no mesmo tick mandam um pedido só, I6), e o campo fica só leitura enquanto o pedido está em voo.
 *
 * O contexto é lido do router com o tipo declarado (`Contexto`), e não inferido da árvore: este arquivo é importado
 * por ela, e a inferência daria um tipo circular (M13 da revisão do plano).
 */
const useContexto = (): Contexto => useRouter().options.context as Contexto

const AVISO_DE_SESSAO = mensagemDoErro(new ErroDaApi(401, 'SESSAO_INVALIDA'))
export const AVISO_DOS_TERMOS = 'Os termos mudaram. Leia e autorize de novo para continuar.'
export const AVISO_DO_CODIGO_VENCIDO = 'O código venceu. Peça outro.'
const SEGUNDOS_PARA_REENVIAR = 30

/** Volta da tela por um erro da entrada: termos que mudaram → 03; desafio vencido → CPF. */
function useVoltaPorErro() {
	const navegar = useNavigate()
	return (tipo: 'termos' | 'venceu') => {
		fluxo.recomecarPeloCpf()
		if (tipo === 'termos') {
			fluxo.exigirNovoAceite()
			return navegar({ to: '/consentimento', search: { termos: 'mudaram' } })
		}
		return navegar({ to: '/cpf', search: { aviso: 'venceu' } })
	}
}

export function RotaDaAbertura({ aviso }: { aviso?: 'sessao' }): JSX.Element {
	const navegar = useNavigate()
	return (
		<Abertura
			aviso={aviso === 'sessao' ? AVISO_DE_SESSAO : undefined}
			aoComecar={() => void navegar({ to: '/consentimento' })}
		/>
	)
}

export function RotaDoConsentimento({ termos }: { termos?: 'mudaram' }): JSX.Element {
	const navegar = useNavigate()
	const { aceite } = useFluxo()
	const [marcado, setMarcado] = useState(aceite)
	const [erro, setErro] = useState<string>()
	return (
		<Consentimento
			marcado={marcado}
			aoMarcar={m => {
				setMarcado(m)
				setErro(undefined)
			}}
			aoAutorizar={() => {
				if (!marcado) return setErro('Marque a caixa para autorizar.')
				fluxo.aceitar()
				void navegar({ to: '/cpf' })
			}}
			aoVoltar={() => void navegar({ to: '/abertura' })}
			urlDosTermos={`${import.meta.env.VITE_SITE_URL ?? ''}/termos`}
			aviso={termos === 'mudaram' ? AVISO_DOS_TERMOS : undefined}
			erro={erro}
		/>
	)
}

export function RotaDoCpf({ aviso }: { aviso?: 'venceu' }): JSX.Element {
	const { api } = useContexto()
	const navegar = useNavigate()
	const voltarPorErro = useVoltaPorErro()
	const [cpf, setCpf] = useState('')
	const [erro, setErro] = useState<string | undefined>(
		aviso === 'venceu' ? AVISO_DO_CODIGO_VENCIDO : undefined,
	)
	const identificar = useAcaoUnica(async (digitos: string) => {
		try {
			const r = await api.identificar(digitos)
			fluxo.identificado(digitos, r)
			await navegar({ to: destinoDaIdentificacao(r) })
		} catch (e) {
			const reacao = reacaoAoErroDaEntrada(e)
			if (reacao.tipo === 'mensagem') setErro(reacao.mensagem)
			else await voltarPorErro(reacao.tipo)
		}
	})
	return (
		<Cpf
			valor={cpf}
			aoMudar={d => {
				setCpf(d)
				setErro(undefined)
			}}
			aoContinuar={() => {
				if (!cpfValido(cpf)) return setErro('Confira o CPF: faltam números ou algum está errado.')
				void identificar.executar(cpf)
			}}
			aoVoltar={() => void navegar({ to: '/consentimento' })}
			ocupado={identificar.ocupado}
			erro={erro}
		/>
	)
}

export function RotaDoEmail(): JSX.Element {
	const { api } = useContexto()
	const navegar = useNavigate()
	const voltarPorErro = useVoltaPorErro()
	const { desafioId } = useFluxo()
	const [email, setEmail] = useState('')
	const [erro, setErro] = useState<string>()
	const informar = useAcaoUnica(async (valor: string) => {
		if (!desafioId) return
		try {
			const r = await api.informarContato(desafioId, valor)
			fluxo.contatoInformado(r.destino)
			await navegar({ to: '/codigo' })
		} catch (e) {
			const reacao = reacaoAoErroDaEntrada(e)
			if (reacao.tipo === 'mensagem') setErro(reacao.mensagem)
			else await voltarPorErro(reacao.tipo)
		}
	})
	return (
		<Email
			valor={email}
			aoMudar={v => {
				setEmail(v)
				setErro(undefined)
			}}
			aoContinuar={() => {
				if (!emailValido(email))
					return setErro('Confira o e-mail: ele precisa ter @ e um domínio, como voce@exemplo.com.')
				void informar.executar(limparEmail(email))
			}}
			aoVoltar={() => {
				fluxo.recomecarPeloCpf()
				void navegar({ to: '/cpf' })
			}}
			ocupado={informar.ocupado}
			erro={erro}
		/>
	)
}

/** A espera do "Reenviar", contada por intervalo desde a montagem e desde cada reenvio (não pelo relógio do aparelho). */
function useEspera(segundos: number) {
	const [restantes, setRestantes] = useState(segundos)
	useEffect(() => {
		const id = setInterval(() => setRestantes(s => Math.max(0, s - 1)), 1000)
		return () => clearInterval(id)
	}, [])
	return { restantes, recomecar: () => setRestantes(segundos) }
}

export function RotaDoCodigo(): JSX.Element {
	const { api, sessao, queryClient } = useContexto()
	const navegar = useNavigate()
	const voltarPorErro = useVoltaPorErro()
	const { desafioId, destino, cpf, codigoCorretor } = useFluxo()
	const [codigo, setCodigo] = useState('')
	const [erro, setErro] = useState<string>()
	const espera = useEspera(SEGUNDOS_PARA_REENVIAR)

	const tratar = async (e: unknown) => {
		const reacao = reacaoAoErroDaEntrada(e)
		if (reacao.tipo === 'mensagem') setErro(reacao.mensagem)
		else await voltarPorErro(reacao.tipo)
	}
	const entrarNoApp = async (valor: string) => {
		if (!desafioId || !cpf) return
		try {
			const r = await api.verificarCodigo({
				desafioId,
				codigo: valor,
				cpf,
				// o corretor do link vai na verificação, onde a API o usa (C1)
				...(codigoCorretor ? { codigoCorretor } : {}),
			})
			await sessao.entrar({ token: r.token, refreshToken: r.refreshToken })
			fluxo.zerar()
			queryClient.removeQueries()
			await navegar({ to: '/', replace: true })
		} catch (e) {
			await tratar(e)
		}
	}
	const pedirOutroCodigo = async () => {
		if (!desafioId) return
		try {
			const r = await api.reenviar(desafioId)
			fluxo.contatoInformado(r.destino)
			setCodigo('')
			setErro(undefined)
			espera.recomecar()
		} catch (e) {
			await tratar(e)
		}
	}
	// uma trava só para os dois: com o "Entrar" em voo o "Reenviar" não sai, e o contrário (review da #285)
	const [emVoo, setEmVoo] = useState<'entrar' | 'reenviar' | null>(null)
	const acao = useAcaoUnica(async (qual: 'entrar' | 'reenviar', valor?: string) => {
		setEmVoo(qual)
		try {
			if (qual === 'entrar') await entrarNoApp(valor ?? '')
			else await pedirOutroCodigo()
		} finally {
			setEmVoo(null)
		}
	})
	return (
		<Codigo
			destino={destino ?? ''}
			valor={codigo}
			aoMudar={v => {
				setCodigo(v)
				setErro(undefined)
			}}
			aoEntrar={() => {
				if (codigo.length === 6) void acao.executar('entrar', codigo)
			}}
			aoReenviar={() => void acao.executar('reenviar')}
			aoVoltar={() => {
				fluxo.recomecarPeloCpf()
				void navegar({ to: '/cpf' })
			}}
			segundosParaReenviar={espera.restantes}
			ocupado={acao.ocupado && emVoo === 'entrar'}
			reenviando={acao.ocupado && emVoo === 'reenviar'}
			erro={erro}
		/>
	)
}

export function RotaDoFaleComADw(): JSX.Element {
	const navegar = useNavigate()
	return (
		<FaleComADw
			urlDoWhatsapp={WHATSAPP_DA_DW}
			aoVoltar={() => {
				fluxo.recomecarPeloCpf()
				void navegar({ to: '/cpf' })
			}}
		/>
	)
}
