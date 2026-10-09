'use client'

import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { tempoDesde } from '@/lib/hub/formatar'
import {
	type AbaDaCentral,
	caminhoDaCentral,
	destinoDaNotificacao,
	type LeituraDaCentral,
	LIMITE_DA_CENTRAL,
	proximoLimite,
} from '@/lib/hub/notificacoes'
import { type Perfil, usePerfil } from '@/lib/hub/perfil'
import { useAcao } from '@/lib/hub/useAcao'
import { EstadoDaTela } from '../../EstadoDaTela'
import {
	AREAS_DO_CORRESPONDENTE,
	AREAS_DO_CORRETOR,
	AREAS_DO_FINANCEIRO,
	AREAS_DO_GERENTE,
	type AreaHub,
} from '../../Navbar'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { Notificacoes } from '../Notificacoes'

/** A navbar do layout não vê o `AreasDoPapel` do `ExigePapel`: a tela comum diz o menu de cada papel. */
const AREAS: Record<Perfil['papel'], AreaHub[]> = {
	CORRETOR: AREAS_DO_CORRETOR,
	CORRESPONDENTE: AREAS_DO_CORRESPONDENTE,
	GERENTE: AREAS_DO_GERENTE,
	FINANCEIRO: AREAS_DO_FINANCEIRO,
}

const NAO_MARCOU = 'Não foi possível marcar agora. Tente de novo.'

/**
 * G02 ligada à API (task 23). Cada um lê e marca só o que é seu: o destinatário sai da sessão, e a rota
 * não recebe ninguém. Marcar é escrita, e toda escrita relê as leituras abertas, o sino junto.
 */
export function NotificacoesConectada({ iniciais }: { iniciais: string }) {
	const papel = usePerfil().perfil?.papel
	const [aba, setAba] = useState<AbaDaCentral>('nao-lidas')
	const [limite, setLimite] = useState(LIMITE_DA_CENTRAL)
	const leitura = useLeitura<LeituraDaCentral>(caminhoDaCentral(aba, limite), { manterAoTrocar: true })
	// a trava é do `useAcao` (ref): dois cliques no mesmo tick não mandam duas escritas
	const acao = useAcao(() => NAO_MARCOU)

	const areas = papel ? AREAS[papel] : undefined
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.G02}
				navbar={{ ativa: 'visao-geral', iniciais, areas }}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { itens, contagem } = leitura.dados
	const naAba = aba === 'nao-lidas' ? contagem.naoLidas : contagem.total
	const mais = proximoLimite({ limite, naAba })

	// relê antes de soltar o controle: a linha marcada não fica à vista com o "Marcar como lida" ligado
	const marcar = (id: string) =>
		acao.executar(`marcar:${id}`, async () => {
			await chamarApi(`/notificacoes/${id}/lida`, { metodo: 'PATCH' })
			await leitura.recarregar()
		})

	const marcarTodas = () =>
		acao.executar('todas', async () => {
			await chamarApi('/notificacoes/lidas', { metodo: 'POST' })
			await leitura.recarregar()
		})

	/**
	 * O clique no aviso leva à tela de onde ele veio e marca como lido no caminho, sem esperar: se a marca
	 * falhar, o aviso só continua não lido, e quem clicou já está onde queria.
	 */
	function abrir(id: string) {
		if (itens.find(item => item.id === id)?.lida !== false) return
		void chamarApi(`/notificacoes/${id}/lida`, { metodo: 'PATCH' }).catch(() => undefined)
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Notificacoes
				iniciais={iniciais}
				areas={areas}
				aba={aba}
				contagem={contagem}
				itens={itens.map(item => ({
					id: item.id,
					titulo: item.titulo,
					descricao: item.descricao,
					quando: tempoDesde(item.criadaEm),
					lida: item.lida,
					href: papel ? destinoDaNotificacao(item, papel) : null,
				}))}
				verMais={mais !== null}
				marcando={acao.ocupada?.startsWith('marcar:') ? acao.ocupada.slice('marcar:'.length) : null}
				marcandoTodas={acao.ocupada === 'todas'}
				erro={acao.erro}
				aoTrocarAba={nova => {
					setAba(nova)
					setLimite(LIMITE_DA_CENTRAL)
					acao.limparErro()
				}}
				aoAbrir={abrir}
				aoMarcarLida={id => void marcar(id)}
				aoMarcarTodas={() => void marcarTodas()}
				aoVerMais={() => {
					if (mais !== null) setLimite(mais)
				}}
			/>
		</EsmaeceAoRecarregar>
	)
}
