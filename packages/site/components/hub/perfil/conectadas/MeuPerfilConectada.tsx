'use client'

import { useState } from 'react'
import type { AuthErrors } from '@/lib/auth/erros'
import { erroDaTrocaDeSenha, trocarSenha } from '@/lib/auth/trocaDeSenha'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mascararTelefone, somenteDigitos } from '@/lib/hub/cadastroDeCliente'
import { carteiraDoPerfil } from '@/lib/hub/carteiraDoPerfil'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { mensagemAoSalvar } from '@/lib/hub/falhas'
import { type Perfil, usePerfil } from '@/lib/hub/perfil'
import { papelLegivel } from '@/lib/papeis'
import { EstadoDaTela } from '../../EstadoDaTela'
import { AREAS_DO_CORRESPONDENTE, AREAS_DO_CORRETOR, AREAS_DO_FINANCEIRO, type AreaHub } from '../../Navbar'
import { MeuPerfil } from '../MeuPerfil'
import { type CampoDaSenha, Seguranca } from '../Seguranca'
import { AlertasConectada } from './AlertasConectada'
import { RodizioDeLeadsConectada } from './RodizioDeLeadsConectada'

/** O que `GET /equipe/me` devolve (`MeuPerfilOutputSchema`, na API). A API de antes não traz `whatsapp`, `creci` e `cpf`. */
interface PerfilLido {
	nome: string
	email: string
	papel: string
	ativo?: boolean
	whatsapp?: string | null
	creci?: string | null
	/** Já mascarado pela API. */
	cpf?: string | null
	noModoCorretor?: boolean
}

const AREAS: Partial<Record<Perfil['papel'], AreaHub[]>> = {
	CORRETOR: AREAS_DO_CORRETOR,
	CORRESPONDENTE: AREAS_DO_CORRESPONDENTE,
	FINANCEIRO: AREAS_DO_FINANCEIRO,
}

const MENSAGEM_DA_SENHA: Partial<Record<AuthErrors, string>> = {
	CREDENCIAIS_INVALIDAS: 'A senha atual não confere.',
	SENHA_FRACA: 'Essa senha não atende aos requisitos mínimos. Tente uma senha diferente.',
	SENHA_IGUAL_A_ATUAL: 'A nova senha não pode ser igual à atual.',
	MUITAS_TENTATIVAS: 'Muitas tentativas seguidas. Aguarde um instante antes de tentar de novo.',
	SESSAO_AUSENTE: 'Para trocar a senha, saia e entre de novo no Hub.',
}

/** A troca de senha, com o estado dela: os campos voltam vazios depois da troca feita. */
function SegurancaConectada({ email }: { email: string }) {
	const vazia = { atual: '', nova: '', confirmacao: '' }
	const [senhas, setSenhas] = useState(vazia)
	const [trocando, setTrocando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	const [trocada, setTrocada] = useState(false)

	async function trocar() {
		const recusa = erroDaTrocaDeSenha(senhas.atual, senhas.nova, senhas.confirmacao)
		setTrocada(false)
		if (recusa) return setErro(recusa)
		setErro(undefined)
		setTrocando(true)
		const resultado = await trocarSenha(senhas.atual, senhas.nova)
		setTrocando(false)
		if (!resultado.sucesso)
			return setErro(MENSAGEM_DA_SENHA[resultado.erro] ?? 'Algo deu errado. Tente novamente.')
		setSenhas(vazia)
		setTrocada(true)
	}

	return (
		<Seguranca
			email={email}
			{...senhas}
			trocando={trocando}
			erro={erro}
			trocada={trocada}
			aoMudar={(campo: CampoDaSenha, valor) => {
				setSenhas(s => ({ ...s, [campo]: valor }))
				setErro(undefined)
				setTrocada(false)
			}}
			aoTrocar={trocar}
		/>
	)
}

/**
 * Meu perfil ligado à API (task 92; redesenho da task 124): lê `GET /equipe/me` e grava o WhatsApp por
 * `PATCH /equipe/me/whatsapp`. A carteira sai das leituras que o Hub já tem, pelo papel (sem endpoint novo), e falha
 * sem derrubar a tela. O campo do WhatsApp recomeça só quando chega uma leitura nova, como o rascunho da G04 — não a
 * cada render, que apagaria o que a pessoa digitou.
 */
export function MeuPerfilConectada({ iniciais }: { iniciais: string }) {
	const papel = usePerfil().perfil?.papel
	const leitura = useLeitura<PerfilLido>('/equipe/me')
	// a mesma chave que a B02 e a B04 leem na primeira página: o cache serve as duas telas
	const leads = useLeitura<{ contagem?: Record<string, number> }>(
		papel === 'CORRETOR' ? '/hub/corretor/leads?pagina=1' : null,
	)
	const clientes = useLeitura<{ pagina?: { total: number } }>(
		papel === 'CORRETOR' ? '/hub/corretor/clientes?pagina=1' : null,
	)
	const equipe = useLeitura<{ indicadores?: { corretoresAtivos: number; correspondentesAtivos: number } }>(
		papel === 'GERENTE' ? '/hub/admin/equipe' : null,
	)
	const processos = useLeitura<{ total?: number }>(
		papel === 'CORRESPONDENTE' ? '/hub/correspondente/visao-geral' : null,
	)
	const [whatsapp, setWhatsapp] = useState('')
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()

	const lido = leitura.estado === 'pronta' ? leitura.dados : null
	const [semeadoCom, setSemeadoCom] = useState<PerfilLido | null>(null)
	if (lido && lido !== semeadoCom) {
		setSemeadoCom(lido)
		setWhatsapp(lido.whatsapp ? mascararTelefone(lido.whatsapp) : '')
	}

	const areas = papel ? AREAS[papel] : undefined
	if (!lido)
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.MEU_PERFIL}
				navbar={{ ativa: 'visao-geral', iniciais, areas }}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	async function salvar() {
		setSalvando(true)
		setErro(undefined)
		try {
			await chamarApi('/equipe/me/whatsapp', {
				metodo: 'PATCH',
				corpo: { whatsapp: somenteDigitos(whatsapp) },
			})
			await leitura.recarregar()
		} catch (e) {
			setErro(mensagemAoSalvar(e))
		} finally {
			setSalvando(false)
		}
	}

	return (
		<MeuPerfil
			iniciais={iniciais}
			areas={areas}
			nome={lido.nome}
			email={lido.email}
			papel={papelLegivel(lido.papel)}
			ativo={lido.ativo ?? true}
			whatsapp={whatsapp}
			salvo={lido.whatsapp ?? null}
			salvando={salvando}
			erro={erro}
			aoMudarWhatsapp={valor => {
				setWhatsapp(valor)
				setErro(undefined)
			}}
			aoSalvar={salvar}
			seguranca={<SegurancaConectada email={lido.email} />}
			// o corretor de verdade: a gerente no modo corretor não tem CRECI (a API manda nulo)
			dadosProfissionais={
				lido.papel === 'CORRETOR' && !lido.noModoCorretor
					? { creci: lido.creci ?? null, cpf: lido.cpf ?? null }
					: undefined
			}
			carteira={carteiraDoPerfil(papel, { leads, clientes, equipe, processos })}
			preferencias={<AlertasConectada />}
			rodizio={
				papel === 'CORRETOR' || papel === 'GERENTE' ? (
					<RodizioDeLeadsConectada gerente={papel === 'GERENTE' && !lido.noModoCorretor} />
				) : undefined
			}
		/>
	)
}
