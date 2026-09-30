'use client'

import { Lock, Plus } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { caminhoDasUnidades } from '@/lib/hub/cadastroDoEstoque'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { casaComTexto, lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { dinheiro } from '@/lib/hub/formatar'
import { mensagemDoErroDoBloqueio } from '@/lib/hub/gerente'
import { navegar } from '@/lib/hub/navegacao'
import { pendente } from '@/lib/hub/pendencias'
import { useAcao } from '@/lib/hub/useAcao'
import { useBuscaNaUrl, useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { NAVBAR_DO_CORRETOR } from '../../corretor/conectadas/navbar'
import { DialogoDeMotivo } from '../../DialogoDeMotivo'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { type EstadoUnidade, Unidades } from '../Unidades'

/** O que `GET /hub/admin/imoveis/:empreendimentoId` devolve (UnidadesDoEmpreendimentoOutputSchema). */
interface UnidadesLidas {
	empreendimento: { id: string; nome: string; publicado: boolean }
	contagem: Record<'TODAS' | EstadoUnidade, number>
	unidades: {
		id: string
		bloco: string
		numero: string
		andar: number
		quartos: number
		metragem: string
		valor: string
		estado: EstadoUnidade
		acao: 'BLOQUEAR' | 'LIBERAR' | null
	}[]
}

const ESTADOS: readonly EstadoUnidade[] = ['DISPONIVEL', 'EM_NEGOCIACAO', 'RESERVADA', 'VENDIDA', 'BLOQUEADA']

/**
 * A10 ligada à API. "Histórico" ainda não tem tela; cai em pendente.
 *
 * Com `consulta`, é o corretor vindo do "Ver detalhes" da B10: a mesma leitura, sem nada que escreva.
 */
export function UnidadesConectada({
	empreendimentoId,
	iniciais,
	consulta = false,
}: {
	empreendimentoId: string
	iniciais: string
	consulta?: boolean
}) {
	/** A aba e a busca moram na URL (`?estado=&busca=`, task 20). */
	const { consulta: naUrl, trocar } = useFiltrosNaUrl()
	const aba = lerFiltro(naUrl, 'estado', ESTADOS) ?? 'TODAS'
	const busca = useBuscaNaUrl(naUrl, trocar)
	const caminho = `${caminhoDasUnidades(empreendimentoId)}${aba === 'TODAS' ? '' : `?estado=${aba}`}`
	const leitura = useLeitura<UnidadesLidas>(caminho, { manterAoTrocar: true })
	/** Publicar, bloquear e desbloquear: uma por vez, com o anel no controle e o erro visível. */
	const andamento = useAcao()
	/** A unidade cujo bloqueio espera o motivo, no diálogo. */
	const [bloqueando, setBloqueando] = useState<{ id: string; nome: string } | null>(null)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erroDoDialogo, setErroDoDialogo] = useState<string | undefined>()
	const navbar = consulta
		? { ativa: 'imoveis' as const, iniciais, ...NAVBAR_DO_CORRETOR }
		: { ativa: 'imoveis' as const, iniciais, acao: { rotulo: 'Nova unidade', icone: Plus } }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A10}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { empreendimento, contagem, unidades } = leitura.dados
	const dados = [
		`${contagem.TODAS} unidades`,
		`${contagem.DISPONIVEL} disponíveis`,
		`${contagem.EM_NEGOCIACAO} em negociação`,
		`${contagem.RESERVADA} reservadas`,
		`${contagem.VENDIDA} vendidas`,
		`${contagem.BLOQUEADA} ${contagem.BLOQUEADA === 1 ? 'bloqueada' : 'bloqueadas'}`,
	].join(' · ')

	/** Publicar e ocultar são a mesma rota: o `PATCH` leva o estado que se quer. */
	async function alternarPublicacao() {
		await andamento.executar('publicacao', async () => {
			await chamarApi(`/empreendimentos/${empreendimentoId}/publicacao`, {
				metodo: 'PATCH',
				corpo: { publicado: !empreendimento.publicado },
			})
			await leitura.recarregar()
		})
	}

	async function agir(id: string, acao: 'BLOQUEAR' | 'LIBERAR' | 'HISTORICO') {
		if (acao === 'HISTORICO') return pendente('historico-da-unidade')()
		if (andamento.ocupada) return
		if (acao === 'BLOQUEAR') {
			// A `Unidade` exige o motivo (422 sem ele): o diálogo só confirma com ele escrito.
			const u = unidades.find(x => x.id === id)
			setMotivo('')
			setErroDoDialogo(undefined)
			setBloqueando({ id, nome: u ? `${u.bloco} · ${u.numero}` : 'Unidade' })
			return
		}
		await andamento.executar(`${id}:LIBERAR`, async () => {
			await chamarApi(`/unidades/${id}/liberacao`, { metodo: 'PATCH', corpo: {} })
			await leitura.recarregar()
		})
	}

	async function bloquear() {
		if (!bloqueando || !motivo.trim()) return
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			await chamarApi(`/unidades/${bloqueando.id}/bloqueio`, {
				metodo: 'PATCH',
				corpo: { motivo: motivo.trim() },
			})
			// fecha com a lista já relida: fechado antes, a unidade aparecia disponível, com o "Bloquear"
			await leitura.recarregar()
			setBloqueando(null)
		} catch (e) {
			setErroDoDialogo(mensagemDoErroDoBloqueio(e))
			// a unidade mudou por baixo: a lista relida já não oferece o bloqueio
			leitura.recarregar()
		} finally {
			setEnviando(false)
		}
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Unidades
				iniciais={iniciais}
				ocupada={andamento.ocupada}
				consulta={consulta}
				empreendimento={{ nome: empreendimento.nome, dados, publicado: empreendimento.publicado }}
				contagem={contagem}
				abaAtiva={aba}
				aoTrocarAba={nova => trocar({ estado: nova === 'TODAS' ? null : nova })}
				busca={busca.texto}
				aoBuscar={busca.aoMudar}
				aoAgir={agir}
				aoAlternarPublicacao={alternarPublicacao}
				aoEditar={() => navegar(`/dwhub/imoveis/${empreendimentoId}/editar`)}
				aoNovaUnidade={() => navegar(`/dwhub/imoveis/${empreendimentoId}/unidades/nova`)}
				// a edição da unidade é só do Gerente: para o corretor, o nome fica texto
				aoEditarUnidade={
					consulta ? undefined : id => navegar(`/dwhub/imoveis/${empreendimentoId}/unidades/${id}/editar`)
				}
				// a busca é local: as unidades do empreendimento vêm inteiras (sem limite de linhas)
				unidades={unidades
					.filter(u => casaComTexto([`${u.bloco} · ${u.numero}`, `${u.bloco} ${u.numero}`], busca.texto))
					.map(u => ({
						id: u.id,
						nome: `${u.bloco} · ${u.numero}`,
						andar: `${u.andar}º`,
						quartos: u.quartos,
						metragem: `${Number(u.metragem)} m²`,
						valor: dinheiro(u.valor),
						estado: u.estado,
						acao: u.acao,
					}))}
				sobreposicao={
					bloqueando ? (
						<DialogoDeMotivo
							icone={Lock}
							tom="danger"
							titulo={`Bloquear ${bloqueando.nome}`}
							subtitulo={empreendimento.nome}
							texto="A unidade sai do estoque à venda até alguém desbloqueá-la. O motivo aparece na lista de bloqueadas e na auditoria."
							acao={{ rotulo: 'Bloquear unidade', icone: Lock }}
							motivo={motivo}
							enviando={enviando}
							erro={erroDoDialogo}
							aoMudarMotivo={setMotivo}
							aoCancelar={() => setBloqueando(null)}
							aoConfirmar={bloquear}
						/>
					) : null
				}
			/>
			<ErroFlutuante texto={andamento.erro} />
		</EsmaeceAoRecarregar>
	)
}
