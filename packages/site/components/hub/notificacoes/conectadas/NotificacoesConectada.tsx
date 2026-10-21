'use client'

import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { tempoDesde } from '@/lib/hub/formatar'
import {
	caminhoDaCentral,
	contagemDasAbas,
	destinoDaNotificacao,
	type LeituraDaCentral,
	LIMITE_DA_CENTRAL,
	lerFiltrosDaCentral,
	naoLidasDoFiltro,
	proximoLimite,
	quantosNaAba,
	seletoresDaCentral,
	tiposDoFiltro,
	vazioDoFiltro,
} from '@/lib/hub/notificacoes'
import { type Perfil, usePerfil } from '@/lib/hub/perfil'
import { useAcao } from '@/lib/hub/useAcao'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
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
 *
 * A aba e os filtros moram na URL (filtros de 20/10): a interseção deles vai à API no `?tipos=`.
 */
export function NotificacoesConectada({ iniciais }: { iniciais: string }) {
	const papel = usePerfil().perfil?.papel
	const { consulta, trocar } = useFiltrosNaUrl()
	const { aba, filtros } = lerFiltrosDaCentral(consulta)
	const tipos = papel ? tiposDoFiltro(filtros, papel) : null
	// a combinação sem tipo nenhum: a leitura vai sem `tipos`, só pela contagem, e a lista fica vazia
	const nenhumTipo = tipos !== null && tipos.length === 0
	/**
	 * O "Ver mais" volta a 50 a cada aba ou filtro novo: a troca zera o `ver` (voltar a um recorte anterior não traz o
	 * limite de antes), e a chave separa "sem filtro" (`*`) da interseção vazia.
	 */
	const recorte = `${aba}|${tipos === null ? '*' : tipos.join(',')}`
	const [ver, setVer] = useState({ recorte, limite: LIMITE_DA_CENTRAL })
	const limite = ver.recorte === recorte ? ver.limite : LIMITE_DA_CENTRAL
	const leitura = useLeitura<LeituraDaCentral>(caminhoDaCentral(aba, limite, tipos), { manterAoTrocar: true })
	// a trava é do `useAcao` (ref): dois cliques no mesmo tick não mandam duas escritas
	const acao = useAcao(() => NAO_MARCOU)

	const areas = papel ? AREAS[papel] : undefined
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.G02}
				navbar={{ iniciais, areas }}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { contagem } = leitura.dados
	const itens = nenhumTipo ? [] : leitura.dados.itens
	const mais = nenhumTipo ? null : proximoLimite({ limite, naAba: quantosNaAba(contagem, aba, tipos) })

	// o clique no aviso sem destino: só marca, e relê antes de soltar o controle (a linha não fica não lida à vista)
	const marcar = (id: string) =>
		acao.executar(`marcar:${id}`, async () => {
			await chamarApi(`/notificacoes/${id}/lida`, { metodo: 'PATCH' })
			await leitura.recarregar()
		})

	/** Com filtro, só os tipos dele. O botão já desliga com a interseção vazia e com a API antiga. */
	const marcarTodas = () =>
		acao.executar('todas', async () => {
			if (tipos?.length === 0) return
			await chamarApi('/notificacoes/lidas', { metodo: 'POST', ...(tipos ? { corpo: { tipos } } : {}) })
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
				contagem={contagemDasAbas(contagem, tipos)}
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
				seletores={papel ? seletoresDaCentral({ contagem, aba, filtros, papel }) : []}
				filtrando={tipos !== null}
				naoLidasNoFiltro={tipos ? naoLidasDoFiltro(contagem, tipos) : null}
				vazio={papel ? vazioDoFiltro(aba, filtros, papel) : null}
				recarregando={leitura.recarregando}
				aoTrocarAba={nova => {
					trocar({ aba: nova === 'todas' ? 'todas' : null })
					setVer({ recorte: '', limite: LIMITE_DA_CENTRAL })
					acao.limparErro()
				}}
				aoFiltrar={(chave, id) => {
					// trocar o assunto limpa o tipo, que só vale dentro dele
					trocar(chave === 'assunto' ? { assunto: id, tipo: null } : { [chave]: id })
					setVer({ recorte: '', limite: LIMITE_DA_CENTRAL })
					acao.limparErro()
				}}
				aoAbrir={abrir}
				aoMarcarLida={id => void marcar(id)}
				aoMarcarTodas={() => void marcarTodas()}
				aoVerMais={() => {
					if (mais !== null) setVer({ recorte, limite: mais })
				}}
			/>
		</EsmaeceAoRecarregar>
	)
}
