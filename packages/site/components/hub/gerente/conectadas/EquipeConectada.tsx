'use client'

import { Plus, UserPlus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { corpoDoConvite } from '@/lib/hub/conviteDeCorretor'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, casaComTexto, lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { duracaoDesde, esperaDesde } from '@/lib/hub/formatar'
import {
	avisoDaRedistribuicao,
	avisoDoProprioPapel,
	type CarteiraMovida,
	conviteNestaOrigem,
	destinosDaOrigem,
	exigeDestino,
	FALHA_DOS_CORRETORES,
	type LeituraDosCorretores,
	mensagemDoErroDaEquipe,
	mensagemDoErroDaRedistribuicao,
	mensagemDoErroDaTrocaDePapel,
	mensagemDoErroDoConvite,
	origemPedeOsCorretores,
	pedeDestino,
	quemSegueATrocaDePapel,
	redistribuicaoEmTelaVelha,
} from '@/lib/hub/gerente'
import { navegar } from '@/lib/hub/navegacao'
import { usePerfil } from '@/lib/hub/perfil'
import { useAcao } from '@/lib/hub/useAcao'
import { useBuscaNaUrl, useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { papelLegivel } from '@/lib/papeis'
import { useAvisar } from '../../AvisoDoHub'
import { AvisoFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { TomSelo } from '../../Selo'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { ConvidarUsuario, LinkDoConvite, ReenviarConvite, type ValoresDoConvite } from '../ConviteDaEquipe'
import { ConfirmarDesativacao, DesativarCorretor } from '../DesativarCorretor'
import { type AbaEquipe, type ContagemDaEquipe, Equipe } from '../Equipe'
import { NAVBAR_DO_GERENTE } from '../navbar'
import { PassarCarga } from '../PassarCarga'
import { TrocarPapel } from '../TrocarPapel'
import { DistribuicaoDaEquipeConectada } from './DistribuicaoDaEquipeConectada'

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
	contagem: ContagemDaEquipe
	pessoas: {
		id: string
		nome: string
		email: string
		papel: string
		carga: number | null
		ultimaAtividadeEm: Date | null
		/** Task 92; a API de antes não manda, e a A11 fica sem a coluna CONTATO. */
		whatsapp?: string | null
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
	PERMISSOES: 'Trocar papel',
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

/**
 * "Corretor · 32 clientes na carteira"; "Correspondente · 3 processos abertos". Com a carga da tela
 * em zero, foi a API que pediu o destino (negociação, interesse ou visita sem cliente na conta da
 * tela): o subtítulo não diz "0 clientes" de quem tem o que passar adiante.
 */
function subtituloDeQuemSai(p: { papel: string; carga: number | null }): string {
	const n = p.carga ?? 0
	const papel = papelLegivel(p.papel)
	if (p.papel === 'CORRESPONDENTE')
		return n > 0
			? `${papel} · ${n} ${n === 1 ? 'processo aberto' : 'processos abertos'}`
			: `${papel} · com processos abertos`
	return n > 0 ? `${papel} · ${carga(p.papel, n)} na carteira` : `${papel} · com carteira em andamento`
}

/** O que `POST /equipe/convites` e o reenvio devolvem (ConvidarUsuarioOutputSchema, na API). */
interface ConviteEmitido {
	link: string
	emailEnviado: boolean
}

interface LinkAberto extends ConviteEmitido {
	nome: string
	email: string
	copiado: boolean
	erro?: string
}

const CONVITE_VAZIO: ValoresDoConvite = { nome: '', email: '', papel: '' }

const ABAS_DA_EQUIPE: readonly AbaEquipe[] = [
	'CORRETORES',
	'CORRESPONDENTES',
	'ADMINISTRADORES',
	'FINANCEIRO',
	'DESATIVADOS',
]

/**
 * A11 ligada à API, na visão do Gerente (D03): a rota só abre para ele. Redistribuir e permissões
 * pedem dados que o pen não desenha (papel novo, processos). Desativar corretor com carteira pede
 * o destino (D03.1); a recusa da API aparece no diálogo ou, fora dele, no aviso flutuante — antes,
 * ela sumia calada. "Convidar usuário" e "Reenviar convite" abrem os diálogos de convite; a linha
 * de quem não aceitou carrega o id do convite, que é o que o reenvio recebe.
 */
export function EquipeConectada({ iniciais }: { iniciais: string }) {
	/** A aba (e o perfil) e a busca moram na URL (`?aba=&busca=`, task 20). */
	const { consulta, trocar } = useFiltrosNaUrl()
	/**
	 * A API que conta `FINANCEIRO` (PR #278) aceita `?aba=FINANCEIRO`; a de antes responde 400. Só a primeira
	 * leitura diz qual é, então a aba só vale depois dela: `?aba=FINANCEIRO` colado na URL abre "Todos" e, se a
	 * contagem trouxer a chave, passa a ser a aba Financeiro.
	 */
	const [financeiroConhecido, setFinanceiroConhecido] = useState(false)
	const aba =
		lerFiltro(
			consulta,
			'aba',
			financeiroConhecido ? ABAS_DA_EQUIPE : ABAS_DA_EQUIPE.filter(a => a !== 'FINANCEIRO'),
		) ?? 'TODOS'
	const busca = useBuscaNaUrl(consulta, trocar)
	const leitura = useLeitura<EquipeLida>(
		caminhoComFiltros('/hub/admin/equipe', { aba: aba === 'TODOS' ? null : aba }),
		// a mesma lista recortada: a troca mantém a tela e a barra do topo avisa
		{ manterAoTrocar: true },
	)
	const contagemLida = leitura.estado === 'pronta' ? leitura.dados.contagem : undefined
	useEffect(() => {
		if (contagemLida) setFinanceiroConhecido('FINANCEIRO' in contagemLida)
	}, [contagemLida])
	const [erro, setErro] = useState<string | undefined>()
	/** Desativar e reativar direto: uma por vez, com o anel no link (varredura de 28/09). */
	const andamento = useAcao(mensagemDoErroDaEquipe)
	const [desativando, setDesativando] = useState<EquipeLida['pessoas'][number] | null>(null)
	/** Desativar sem nada a passar adiante também pergunta antes (anexo B, item 43). */
	const [confirmando, setConfirmando] = useState<EquipeLida['pessoas'][number] | null>(null)
	const [destinoId, setDestinoId] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erroDoDialogo, setErroDoDialogo] = useState<string | undefined>()
	const [convite, setConvite] = useState<ValoresDoConvite | null>(null)
	const [reenviando, setReenviando] = useState<EquipeLida['pessoas'][number] | null>(null)
	/** Depois de convidar ou reenviar: o link para o Gerente copiar (08/10). */
	const [linkAberto, setLinkAberto] = useState<LinkAberto | null>(null)
	/** "Trocar papel" da linha (D03.6, task 25): quem e o papel escolhido. */
	const [trocandoPapel, setTrocandoPapel] = useState<{
		pessoa: EquipeLida['pessoas'][number]
		papel: string
	} | null>(null)
	const { perfil, recarregar: recarregarPerfil } = usePerfil()
	const avisar = useAvisar()
	/** "Redistribuir" da linha (D03.7 e D03.8, task 26): de quem saem a carteira ou os processos. */
	const [redistribuindo, setRedistribuindo] = useState<EquipeLida['pessoas'][number] | null>(null)
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const semAviso = useCallback(() => setAviso(null), [])
	/**
	 * A gerente passa a carteira a corretor, e a aba aberta (Administradores) só traz gerentes: os destinos
	 * dela vêm de uma leitura própria dos corretores, ligada só enquanto o diálogo dela está aberto (task 118).
	 * Uma leitura a mais, e não a troca da aba: a lista atrás do diálogo não muda.
	 */
	const origemDoDialogo = desativando ?? redistribuindo
	const corretoresLidos = useLeitura<EquipeLida>(
		origemPedeOsCorretores(origemDoDialogo)
			? caminhoComFiltros('/hub/admin/equipe', { aba: 'CORRETORES' })
			: null,
	)
	const navbar = {
		...NAVBAR_DO_GERENTE,
		ativa: 'equipe' as const,
		iniciais,
		acao: { rotulo: 'Convidar usuário', icone: UserPlus, iconeNoCelular: Plus },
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
	// a busca é local: a equipe vem inteira (sem limite de linhas) e é curta
	const visiveis = pessoas.filter(p => casaComTexto([p.nome, p.email], busca.texto))
	const leituraDosCorretores: LeituraDosCorretores =
		corretoresLidos.estado === 'pronta'
			? { estado: 'pronta', pessoas: corretoresLidos.dados.pessoas }
			: corretoresLidos.estado === 'erro'
				? { estado: 'erro', erro: corretoresLidos.erro }
				: { estado: 'carregando' }
	const destinosDoDialogo = origemDoDialogo
		? destinosDaOrigem(origemDoDialogo, pessoas, leituraDosCorretores)
		: null
	/** O aviso e a recusa citam o destino pelo nome: ele pode não estar na lista da aba. */
	const nomeDoDestino = (id: string) => destinosDoDialogo?.destinos.find(d => d.valor === id)?.rotulo
	const erroDosDestinos = destinosDoDialogo?.estado === 'erro' ? FALHA_DOS_CORRETORES : undefined

	async function agir(pessoaId: string, acaoId: string) {
		setErro(undefined)
		const pessoa = pessoas.find(p => p.id === pessoaId)
		if (acaoId === 'REDISTRIBUIR' && pessoa) {
			setDestinoId('')
			setErroDoDialogo(undefined)
			return setRedistribuindo(pessoa)
		}
		if (acaoId === 'PERMISSOES' && pessoa) {
			setErroDoDialogo(undefined)
			return setTrocandoPapel({ pessoa, papel: pessoa.papel })
		}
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
		if (acaoId === 'DESATIVAR' && pessoa) {
			if (exigeDestino(pessoa)) return pedirDestino(pessoa)
			setErroDoDialogo(undefined)
			return setConfirmando(pessoa)
		}
		await andamento.executar(`${pessoaId}:${acaoId}`, async () => {
			await chamarApi(`/equipe/${pessoaId}/ativo`, { metodo: 'PATCH', corpo: { ativo: true } })
			await leitura.recarregar()
		})
	}

	async function desativarConfirmado() {
		if (!confirmando) return
		const quem = confirmando
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			await chamarApi(`/equipe/${quem.id}/ativo`, { metodo: 'PATCH', corpo: { ativo: false } })
			// fecha com a lista já relida, como a desativação com destino
			await leitura.recarregar()
			setConfirmando(null)
		} catch (e) {
			// A carteira ou o processo que a tela não conta também exige destino: vira o diálogo dele.
			if (pedeDestino(e)) {
				setConfirmando(null)
				setDestinoId('')
				setDesativando(quem)
				return
			}
			setErroDoDialogo(mensagemDoErroDaEquipe(e, undefined, quem.papel))
		} finally {
			setEnviando(false)
		}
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
			setErroDoDialogo(mensagemDoErroDaEquipe(e, nomeDoDestino(destinoId), desativando.papel))
		} finally {
			setEnviando(false)
		}
	}

	/**
	 * Tudo de uma vez (decisão de 12/10): a carteira inteira do corretor, ou todos os processos abertos do
	 * correspondente, que a API lê na transação (`origemId`), e não da tela.
	 */
	async function redistribuir() {
		if (!redistribuindo) return
		const origem = redistribuindo
		const destino = nomeDoDestino(destinoId) ?? ''
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			const texto =
				origem.papel === 'CORRESPONDENTE'
					? avisoDaRedistribuicao(
							origem,
							destino,
							(
								await chamarApi<{ movidos: number }>('/equipe/redistribuicao', {
									metodo: 'POST',
									corpo: { origemId: origem.id, destinoId },
								})
							).movidos,
						)
					: avisoDaRedistribuicao(
							origem,
							destino,
							(
								await chamarApi<{ movidos: CarteiraMovida }>(`/equipe/${origem.id}/carteira`, {
									metodo: 'POST',
									corpo: { destinoId },
								})
							).movidos,
						)
			// fecha com a lista já relida: a carga das duas linhas muda junto
			await leitura.recarregar()
			setRedistribuindo(null)
			setAviso({ texto, chave: Date.now() })
		} catch (e) {
			if (redistribuicaoEmTelaVelha(e)) {
				await leitura.recarregar()
				setRedistribuindo(null)
				setErro(mensagemDoErroDaRedistribuicao(e, origem))
				return
			}
			setErroDoDialogo(mensagemDoErroDaRedistribuicao(e, origem, destino || undefined))
		} finally {
			setEnviando(false)
		}
	}

	async function trocarPapel() {
		if (!trocandoPapel) return
		const { pessoa, papel } = trocandoPapel
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			const sairDaD03 = pessoa.id === perfil?.id && papel !== 'GERENTE'
			// quem se rebaixa sai da D03: a escrita não a relê, que já daria 403 por baixo da saída (#256)
			await chamarApi(`/equipe/${pessoa.id}/papel`, {
				metodo: 'PATCH',
				corpo: { papel },
				semReler: sairDaD03,
			})
			/**
			 * O próprio Gerente que deixou de ser Gerente não lê mais esta tela (reler a D03 daria 403). Relê o
			 * perfil, sai para a raiz do papel novo substituindo a entrada (o Voltar não o devolve a uma tela
			 * que cairia no "sem permissão", seção 3 da `revisar-pr`) e avisa pelo aviso do layout, que
			 * atravessa a troca de tela (spec da 25, review da #255).
			 */
			if (sairDaD03) {
				await recarregarPerfil()
				navegar('/dwhub', { substituir: true })
				avisar(avisoDoProprioPapel(papel))
				return
			}
			// fecha com a lista já relida, como a desativação
			await leitura.recarregar()
			setTrocandoPapel(null)
		} catch (e) {
			// o diálogo velho (outro Gerente trocou antes): relê a D03 e fecha, com o texto por cima
			if (e instanceof ErroDaApi && e.codigo === 'PAPEL_SEM_MUDANCA') {
				await leitura.recarregar()
				setTrocandoPapel(null)
				setErro(mensagemDoErroDaTrocaDePapel(e, pessoa.nome))
				return
			}
			setErroDoDialogo(mensagemDoErroDaTrocaDePapel(e, pessoa.nome))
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
			const emitido = await chamarApi<ConviteEmitido>('/equipe/convites', {
				metodo: 'POST',
				corpo: corpoDoConvite(convite),
			})
			await leitura.recarregar()
			setConvite(null)
			abrirLink(convite, emitido)
		} catch (e) {
			// A API de antes do link (a Vercel publica antes do Render): o convite foi gravado e só o e-mail
			// falhou. Fecha o diálogo, e a linha nova tem o reenvio. Sai quando o Render tiver o link.
			if (e instanceof ErroDaApi && e.codigo === 'EMAIL_DO_CONVITE_FALHOU') {
				setConvite(null)
				setErro(mensagemDoErroDoConvite(e))
				leitura.recarregar()
				return
			}
			setErroDoDialogo(mensagemDoErroDoConvite(e))
			// Convidado por outra aba ou outro Gerente: a linha que a mensagem manda usar ainda não está na lista.
			if (e instanceof ErroDaApi && e.codigo === 'EMAIL_JA_CONVIDADO') leitura.recarregar()
		} finally {
			setEnviando(false)
		}
	}

	function abrirLink(pessoa: { nome: string; email: string }, emitido: ConviteEmitido) {
		// a API de antes do link não devolve `link`: sem ele, fica como era (só o e-mail)
		if (!emitido?.link) return
		setLinkAberto({
			nome: pessoa.nome,
			email: pessoa.email,
			link: conviteNestaOrigem(emitido.link, window.location.origin),
			emailEnviado: emitido.emailEnviado,
			copiado: false,
		})
	}

	function copiarLink() {
		if (!linkAberto) return
		// dentro do `then`: sem `navigator.clipboard` (página fora de https), o erro cai no `catch`
		Promise.resolve()
			.then(() => navigator.clipboard.writeText(linkAberto.link))
			.then(() => setLinkAberto(aberto => aberto && { ...aberto, copiado: true, erro: undefined }))
			.catch(() =>
				setLinkAberto(
					aberto => aberto && { ...aberto, erro: 'Não deu para copiar. Selecione o link e copie à mão.' },
				),
			)
	}

	async function reenviarConvite() {
		if (!reenviando) return
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			const emitido = await chamarApi<ConviteEmitido>(`/equipe/convites/${reenviando.id}/reenvio`, {
				metodo: 'POST',
			})
			await leitura.recarregar()
			setReenviando(null)
			abrirLink(reenviando, emitido)
		} catch (e) {
			setErroDoDialogo(mensagemDoErroDoConvite(e))
		} finally {
			setEnviando(false)
		}
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Equipe
				doGerente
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
						? `o mais antigo ${esperaDesde(i.conviteMaisAntigoEm, agora)}`
						: 'nenhum esperando',
				}}
				contagem={contagem}
				abaAtiva={aba}
				aoTrocarAba={nova => trocar({ aba: nova === 'TODOS' ? null : nova })}
				busca={busca.texto}
				aoBuscar={busca.aoMudar}
				aoTrocarFiltros={trocar}
				// as linhas que sobram da busca local; enquanto a lista relê, sem número (D-2)
				total={leitura.recarregando ? undefined : visiveis.length}
				aoAgir={agir}
				ocupada={andamento.ocupada}
				aoConvidar={abrirConvite}
				distribuicao={<DistribuicaoDaEquipeConectada />}
				pessoas={visiveis.map(p => ({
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
					ultimaAtividade: p.ultimaAtividadeEm ? duracaoDesde(p.ultimaAtividadeEm, agora) : null,
					whatsapp: p.whatsapp,
					situacao: SITUACAO[p.situacao],
					acoes: p.acoes.map(acao => ({
						id: acao,
						rotulo: ROTULO_DA_ACAO[acao],
						perigosa: acao === 'DESATIVAR',
					})),
				}))}
				sobreposicao={
					<AnimatePresence>
						{desativando ? (
							<DesativarCorretor
								key="desativar"
								nome={desativando.nome}
								doCorrespondente={desativando.papel === 'CORRESPONDENTE'}
								subtitulo={subtituloDeQuemSai(desativando)}
								destinos={destinosDoDialogo?.destinos ?? []}
								carregandoDestinos={destinosDoDialogo?.estado === 'carregando'}
								destinoId={destinoId}
								enviando={enviando}
								erro={erroDoDialogo ?? erroDosDestinos}
								aoEscolherDestino={setDestinoId}
								aoVoltar={() => setDesativando(null)}
								aoConfirmar={desativarComDestino}
							/>
						) : null}
						{confirmando ? (
							<ConfirmarDesativacao
								key="confirmar"
								nome={confirmando.nome}
								subtitulo={`${papelLegivel(confirmando.papel)} · ${confirmando.email}`}
								enviando={enviando}
								erro={erroDoDialogo}
								aoCancelar={() => setConfirmando(null)}
								aoConfirmar={desativarConfirmado}
							/>
						) : null}
						{convite ? (
							<ConvidarUsuario
								key="convidar"
								valores={convite}
								enviando={enviando}
								erro={erroDoDialogo}
								aoMudar={(campo, valor) => setConvite({ ...convite, [campo]: valor })}
								aoCancelar={() => setConvite(null)}
								aoEnviar={enviarConvite}
							/>
						) : null}
						{redistribuindo ? (
							<PassarCarga
								key="redistribuir"
								nome={redistribuindo.nome}
								doCorrespondente={redistribuindo.papel === 'CORRESPONDENTE'}
								subtitulo={subtituloDeQuemSai(redistribuindo)}
								destinos={destinosDoDialogo?.destinos ?? []}
								carregandoDestinos={destinosDoDialogo?.estado === 'carregando'}
								destinoId={destinoId}
								enviando={enviando}
								erro={erroDoDialogo ?? erroDosDestinos}
								aoEscolherDestino={setDestinoId}
								aoVoltar={() => setRedistribuindo(null)}
								aoConfirmar={redistribuir}
							/>
						) : null}
						{trocandoPapel ? (
							<TrocarPapel
								key="trocar-papel"
								nome={trocandoPapel.pessoa.nome}
								subtitulo={`${papelLegivel(trocandoPapel.pessoa.papel)} · ${trocandoPapel.pessoa.email}`}
								papelAtual={trocandoPapel.pessoa.papel}
								papel={trocandoPapel.papel}
								bloqueio={quemSegueATrocaDePapel(trocandoPapel.pessoa)}
								enviando={enviando}
								erro={erroDoDialogo}
								aoEscolher={papel => setTrocandoPapel({ ...trocandoPapel, papel })}
								aoCancelar={() => setTrocandoPapel(null)}
								aoConfirmar={trocarPapel}
							/>
						) : null}
						{reenviando ? (
							<ReenviarConvite
								key="reenviar"
								nome={reenviando.nome}
								email={reenviando.email}
								enviando={enviando}
								erro={erroDoDialogo}
								aoCancelar={() => setReenviando(null)}
								aoConfirmar={reenviarConvite}
							/>
						) : null}
						{linkAberto ? (
							<LinkDoConvite
								key="link"
								nome={linkAberto.nome}
								email={linkAberto.email}
								link={linkAberto.link}
								emailEnviado={linkAberto.emailEnviado}
								copiado={linkAberto.copiado}
								erro={linkAberto.erro}
								aoCopiar={copiarLink}
								aoFechar={() => setLinkAberto(null)}
							/>
						) : null}
						{(erro ?? andamento.erro) ? (
							<p key="erro" className="dwhub-erro dwhub-erro-flutuante" role="alert">
								{erro ?? andamento.erro}
							</p>
						) : null}
					</AnimatePresence>
				}
			/>
			<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={semAviso} />
		</EsmaeceAoRecarregar>
	)
}
