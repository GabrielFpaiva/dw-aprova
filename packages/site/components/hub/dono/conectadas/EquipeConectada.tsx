'use client'

import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import {
	destinosDaCarteira,
	exigeDestino,
	mensagemDoErroDaEquipe,
	mensagemDoErroDoConvite,
	pedeDestino,
} from '@/lib/hub/dono'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { duracaoDesde } from '@/lib/hub/formatar'
import { pendente } from '@/lib/hub/pendencias'
import { useAcao } from '@/lib/hub/useAcao'
import { papelLegivel } from '@/lib/papeis'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { TomSelo } from '../../Selo'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { ConvidarUsuario, ReenviarConvite, type ValoresDoConvite } from '../ConviteDaEquipe'
import { DesativarCorretor } from '../DesativarCorretor'
import { type AbaEquipe, Equipe } from '../Equipe'
import { NAVBAR_DO_DONO } from '../navbar'

type AcaoDaEquipe = 'REDISTRIBUIR' | 'PERMISSOES' | 'DESATIVAR' | 'REATIVAR' | 'REENVIAR_CONVITE'
type SituacaoPessoa = 'ATIVO' | 'SOBRECARREGADO' | 'DESATIVADO' | 'CONVITE_PENDENTE'

/** O que `GET /hub/admin/equipe` devolve (EquipeComCargaOutputSchema, na API). */
interface EquipeLida {
	indicadores: {
		corretoresAtivos: number
		corretoresSemLeadNaSemana: number
		correspondentesAtivos: number
		cargaMediaDoCorrespondente: number
		convitesPendentes: number
		conviteMaisAntigoEm: Date | null
	}
	contagem: Record<AbaEquipe, number>
	pessoas: {
		id: string
		nome: string
		email: string
		papel: string
		carga: number | null
		ultimoAcessoEm: Date | null
		situacao: SituacaoPessoa
		acoes: AcaoDaEquipe[]
	}[]
}

const SITUACAO: Record<SituacaoPessoa, { rotulo: string; tom: TomSelo }> = {
	ATIVO: { rotulo: 'Ativo', tom: 'green' },
	SOBRECARREGADO: { rotulo: 'Sobrecarregado', tom: 'warn' },
	DESATIVADO: { rotulo: 'Desativado', tom: 'neutro' },
	CONVITE_PENDENTE: { rotulo: 'Convite pendente', tom: 'info' },
}

const ROTULO_DA_ACAO: Record<AcaoDaEquipe, string> = {
	REDISTRIBUIR: 'Redistribuir',
	PERMISSOES: 'Permissões',
	DESATIVAR: 'Desativar',
	REATIVAR: 'Reativar',
	REENVIAR_CONVITE: 'Reenviar convite',
}

/** A carga se lê conforme o papel: carteira para o corretor, processos para o correspondente. */
function carga(papel: string, valor: number | null): string | null {
	if (valor === null) return null
	if (papel === 'CORRESPONDENTE') return `${valor} ${valor === 1 ? 'processo' : 'processos'}`
	return `${valor} ${valor === 1 ? 'cliente' : 'clientes'}`
}

const CONVITE_VAZIO: ValoresDoConvite = { nome: '', email: '', papel: '' }

/**
 * A11 ligada à API, na visão do Dono (D03): a rota só abre para ele. Redistribuir e permissões
 * pedem dados que o pen não desenha (papel novo, processos). Desativar corretor com carteira pede
 * o destino (D03.1); a recusa da API aparece no diálogo ou, fora dele, no aviso flutuante — antes,
 * ela sumia calada. "Convidar usuário" e "Reenviar convite" abrem os diálogos de convite; a linha
 * de quem não aceitou carrega o id do convite, que é o que o reenvio recebe.
 */
export function EquipeConectada({ iniciais }: { iniciais: string }) {
	const [aba, setAba] = useState<AbaEquipe>('TODOS')
	const leitura = useLeitura<EquipeLida>(
		aba === 'TODOS' ? '/hub/admin/equipe' : `/hub/admin/equipe?aba=${aba}`,
		// a mesma lista recortada: a troca mantém a tela e a barra do topo avisa
		{ manterAoTrocar: true },
	)
	const [erro, setErro] = useState<string | undefined>()
	/** Desativar e reativar direto: uma por vez, com o anel no link (varredura de 28/09). */
	const andamento = useAcao(mensagemDoErroDaEquipe)
	const [desativando, setDesativando] = useState<EquipeLida['pessoas'][number] | null>(null)
	const [destinoId, setDestinoId] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erroDoDialogo, setErroDoDialogo] = useState<string | undefined>()
	const [convite, setConvite] = useState<ValoresDoConvite | null>(null)
	const [reenviando, setReenviando] = useState<EquipeLida['pessoas'][number] | null>(null)
	const navbar = {
		...NAVBAR_DO_DONO,
		ativa: 'equipe' as const,
		iniciais,
		acao: { rotulo: 'Convidar usuário', icone: UserPlus },
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A11}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { indicadores: i, contagem, pessoas } = leitura.dados
	const agora = new Date()

	async function agir(pessoaId: string, acaoId: string) {
		if (acaoId === 'REDISTRIBUIR') return pendente('redistribuir-carteira-pela-linha')()
		if (acaoId === 'PERMISSOES') return pendente('permissoes-do-usuario')()
		setErro(undefined)
		const pessoa = pessoas.find(p => p.id === pessoaId)
		if (acaoId === 'REENVIAR_CONVITE' && pessoa) {
			setErroDoDialogo(undefined)
			return setReenviando(pessoa)
		}
		if (acaoId !== 'DESATIVAR' && acaoId !== 'REATIVAR') return
		const pedirDestino = (quem: EquipeLida['pessoas'][number]) => {
			setDestinoId('')
			setErroDoDialogo(undefined)
			setDesativando(quem)
		}
		if (acaoId === 'DESATIVAR' && pessoa && exigeDestino(pessoa)) return pedirDestino(pessoa)
		await andamento.executar(`${pessoaId}:${acaoId}`, async () => {
			try {
				await chamarApi(`/equipe/${pessoaId}/ativo`, {
					metodo: 'PATCH',
					corpo: { ativo: acaoId === 'REATIVAR' },
				})
				await leitura.recarregar()
			} catch (e) {
				// A carteira que a tela não conta (negociação, interesse, visita) também exige destino.
				if (acaoId === 'DESATIVAR' && pessoa && pedeDestino(e)) return pedirDestino(pessoa)
				throw e
			}
		})
	}

	async function desativarComDestino() {
		if (!desativando) return
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			await chamarApi(`/equipe/${desativando.id}/ativo`, {
				metodo: 'PATCH',
				corpo: { ativo: false, destinoId },
			})
			// fecha com a lista já relida: fechado antes, a pessoa desativada aparecia ativa por um instante
			await leitura.recarregar()
			setDesativando(null)
		} catch (e) {
			setErroDoDialogo(mensagemDoErroDaEquipe(e, pessoas.find(p => p.id === destinoId)?.nome))
		} finally {
			setEnviando(false)
		}
	}

	function abrirConvite() {
		setErro(undefined)
		setErroDoDialogo(undefined)
		setConvite(CONVITE_VAZIO)
	}

	async function enviarConvite() {
		if (!convite) return
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			await chamarApi('/equipe/convites', {
				metodo: 'POST',
				corpo: { nome: convite.nome.trim(), email: convite.email.trim(), papel: convite.papel },
			})
			await leitura.recarregar()
			setConvite(null)
		} catch (e) {
			setErroDoDialogo(mensagemDoErroDoConvite(e))
			// Convidado por outra aba ou outro Dono: a linha que a mensagem manda usar ainda não está na lista.
			if (e instanceof ErroDaApi && e.codigo === 'EMAIL_JA_CONVIDADO') leitura.recarregar()
		} finally {
			setEnviando(false)
		}
	}

	async function reenviarConvite() {
		if (!reenviando) return
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			await chamarApi(`/equipe/convites/${reenviando.id}/reenvio`, { metodo: 'POST' })
			await leitura.recarregar()
			setReenviando(null)
		} catch (e) {
			setErroDoDialogo(mensagemDoErroDoConvite(e))
		} finally {
			setEnviando(false)
		}
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Equipe
				doDono
				iniciais={iniciais}
				corretores={{
					valor: i.corretoresAtivos,
					detalhe: `${i.corretoresSemLeadNaSemana} sem cliente novo há 7 dias`,
				}}
				correspondentes={{
					valor: i.correspondentesAtivos,
					detalhe: `carga média de ${i.cargaMediaDoCorrespondente} ${i.cargaMediaDoCorrespondente === 1 ? 'processo' : 'processos'}`,
				}}
				convites={{
					valor: i.convitesPendentes,
					detalhe: i.conviteMaisAntigoEm
						? `o mais antigo ${duracaoDesde(i.conviteMaisAntigoEm, agora)}`
						: 'nenhum esperando',
				}}
				contagem={contagem}
				abaAtiva={aba}
				aoTrocarAba={setAba}
				aoAgir={agir}
				ocupada={andamento.ocupada}
				aoConvidar={abrirConvite}
				pessoas={pessoas.map(p => ({
					id: p.id,
					nome: p.nome,
					iniciais: p.nome
						.split(/\s+/)
						.filter(Boolean)
						.map(parte => parte[0])
						.slice(0, 2)
						.join('')
						.toUpperCase(),
					email: p.email,
					perfil: papelLegivel(p.papel),
					carga: carga(p.papel, p.carga),
					ultimoAcesso: p.ultimoAcessoEm ? duracaoDesde(p.ultimoAcessoEm, agora) : null,
					situacao: SITUACAO[p.situacao],
					acoes: p.acoes.map(acao => ({
						id: acao,
						rotulo: ROTULO_DA_ACAO[acao],
						perigosa: acao === 'DESATIVAR',
					})),
				}))}
				sobreposicao={
					<>
						{desativando ? (
							<DesativarCorretor
								nome={desativando.nome}
								subtitulo={`${papelLegivel(desativando.papel)} · ${carga(desativando.papel, desativando.carga)} na carteira`}
								destinos={destinosDaCarteira(pessoas, desativando.id)}
								destinoId={destinoId}
								enviando={enviando}
								erro={erroDoDialogo}
								aoEscolherDestino={setDestinoId}
								aoVoltar={() => setDesativando(null)}
								aoConfirmar={desativarComDestino}
							/>
						) : null}
						{convite ? (
							<ConvidarUsuario
								valores={convite}
								enviando={enviando}
								erro={erroDoDialogo}
								aoMudar={(campo, valor) => setConvite({ ...convite, [campo]: valor })}
								aoCancelar={() => setConvite(null)}
								aoEnviar={enviarConvite}
							/>
						) : null}
						{reenviando ? (
							<ReenviarConvite
								nome={reenviando.nome}
								email={reenviando.email}
								enviando={enviando}
								erro={erroDoDialogo}
								aoCancelar={() => setReenviando(null)}
								aoConfirmar={reenviarConvite}
							/>
						) : null}
						{(erro ?? andamento.erro) ? (
							<p className="dwhub-erro dwhub-erro-flutuante" role="alert">
								{erro ?? andamento.erro}
							</p>
						) : null}
					</>
				}
			/>
		</EsmaeceAoRecarregar>
	)
}
