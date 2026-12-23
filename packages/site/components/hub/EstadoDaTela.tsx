'use client'

import { LayoutDashboard, LogOut, type LucideIcon, RotateCw } from 'lucide-react'
import { type ReactNode, useContext, useState } from 'react'
import { relerAsLeituras } from '@/lib/hub/api'
import type { DesenhoDoEsqueleto, FormaDaTela } from '@/lib/hub/esqueleto'
import { motivoDaFalha, textoDaFalhaDeLeitura } from '@/lib/hub/falhas'
import { voltarAoModoGerente } from '@/lib/hub/modo'
import { PerfilDoHubContext, usePerfil } from '@/lib/hub/perfil'
import { Botao } from './Botao'
import { Esqueleto, EsqueletoDePainel } from './Esqueleto'
import type { NavbarProps } from './Navbar'
import { TelaHub, useNavbarNoQuadro, useNoQuadro } from './TelaHub'

/**
 * Carregando ou erro de uma tela do Hub, dentro do mesmo quadro. Carregando segue o G03: a navbar
 * fica e só o corpo vira esqueleto, com a `forma` da tela que vai chegar (`lib/hub/esqueleto.ts`:
 * a tela passa o seu desenho de `ESQUELETO_DA_TELA`, ou só a forma).
 */
export function EstadoDaTela({
	navbar,
	erro,
	forma,
	cabecalho,
}: {
	navbar: Omit<NavbarProps, 'acao'> & {
		acao?: { rotulo: string; icone: LucideIcon; iconeNoCelular?: LucideIcon }
	}
	erro?: Error
	forma?: FormaDaTela | DesenhoDoEsqueleto
	/** O que a tela mostra já antes do dado (as abas de Leads); a `forma` dela tem `topo: 'nenhum'`. */
	cabecalho?: ReactNode
}) {
	// Carregando e erro não agem: a ação da navbar aparece, mas desenhada desabilitada.
	const acao = navbar.acao
		? {
				rotulo: navbar.acao.rotulo,
				icone: navbar.acao.icone,
				iconeNoCelular: navbar.acao.iconeNoCelular,
				desabilitado: true as const,
			}
		: undefined
	return (
		<TelaHub navbar={{ ...navbar, acao }}>
			{cabecalho}
			{erro ? (
				<FalhaDaLeitura erro={erro} />
			) : (
				<div role="status">
					<span className="dwhub-sr">Carregando…</span>
					<Esqueleto forma={forma ?? 'painel'} />
				</div>
			)}
		</TelaHub>
	)
}

/**
 * O miolo do carregando de uma tela que já mostrou a barra de filtros (125-A): o painel de linhas no lugar da lista, sem
 * cabeçalho nem abas, porque esses a tela já tem. Sob a mesma raiz da falha e da lista, a barra não remonta.
 */
export function CarregandoDoMiolo() {
	return (
		<div role="status">
			<span className="dwhub-sr">Carregando…</span>
			<EsqueletoDePainel />
		</div>
	)
}

/**
 * Carregando ou erro antes de saber quem está no Hub (o perfil relendo, no `ExigePapel`): o quadro da
 * tela sem a navbar. Com ela, a navbar sem papel cairia no menu do administrador — e um corretor o
 * veria por um instante, ou de vez, no erro.
 */
export function EstadoSemPerfil({ erro }: { erro?: boolean }) {
	// No quadro do layout, a navbar sai e o quadro guarda o lugar dela.
	const noQuadro = useNoQuadro()
	useNavbarNoQuadro(null)
	const corpo = erro ? (
		<div className="dwhub-estado-erro" role="alert">
			<p className="dwhub-estado">Não foi possível carregar o seu perfil.</p>
			{/* Perfil que não carrega (a conta desativada vai antes ao aviso, task 106.9): sem o Sair, a pessoa ficava presa aqui. */}
			<div className="dwhub-acoes-linha">
				<TentarDeNovoOPerfil />
				<Sair />
			</div>
		</div>
	) : (
		<div role="status">
			<span className="dwhub-sr">Carregando…</span>
			<Esqueleto semNavbar={noQuadro} />
		</div>
	)
	if (noQuadro) return corpo
	return (
		<div className="dwhub-tela">
			<div className="dwhub-tela-corpo">{corpo}</div>
		</div>
	)
}

/** O carregando e o erro de um conteúdo que aparece dentro de uma aba, sem moldura de página. */
export function EstadoNaAba({ erro }: { erro?: Error }) {
	if (erro && motivoDaFalha(erro) !== 'falha') return <FalhaDaLeitura erro={erro} classe="dwhub-erro" />
	return erro ? (
		<div className="dwhub-estado-erro" role="alert">
			<p className="dwhub-erro">Não deu para carregar agora.</p>
			<TentarDeNovo />
		</div>
	) : (
		<div role="status">
			<span className="dwhub-sr">Carregando…</span>
			<EsqueletoDePainel linhas={3} />
		</div>
	)
}

/**
 * O erro de leitura pelo motivo (`lib/hub/falhas.ts`): só a falha passageira oferece "Tentar de novo".
 * Sem permissão (403) ou o que não existe mais (404) diz isso, em vez de mandar a pessoa tentar de
 * novo o que vai falhar igual.
 */
export function FalhaDaLeitura({ erro, classe = 'dwhub-estado' }: { erro: Error; classe?: string }) {
	const motivo = motivoDaFalha(erro)
	const { texto, tentarDeNovo } = textoDaFalhaDeLeitura(motivo)
	/*
	 * No modo corretor (task 118, passo 3), o link de gerente (e-mail, sino) para o cliente ou a negociação de outro
	 * corretor dá 404 ou 403 na tela do corretor: a saída é reabrir a mesma página no modo gerente.
	 */
	// o contexto, e não `usePerfil`: fora do layout (as stories) ele leria `/equipe/me` por conta própria
	const noModo = useContext(PerfilDoHubContext)?.perfil?.noModoCorretor === true
	const doModo = noModo && (motivo === 'nao-encontrado' || motivo === 'sem-permissao')
	return (
		<div className="dwhub-estado-erro" role="alert">
			<p className={classe}>
				{doModo && motivo === 'nao-encontrado' ? 'No modo corretor, você vê só a sua carteira.' : texto}
			</p>
			{tentarDeNovo ? <TentarDeNovo /> : null}
			{doModo ? (
				<Botao
					variante="secundario"
					icone={LayoutDashboard}
					aoClicar={() => voltarAoModoGerente(`${window.location.pathname}${window.location.search}`)}
				>
					Voltar ao modo gerente
				</Botao>
			) : null}
		</div>
	)
}

/**
 * O "Sair" do menu do perfil, para quando não há menu. O `import()` no clique pelo mesmo motivo do
 * `MenuDePerfil`: o SDK de auth fica fora do grafo das telas e das stories.
 */
function Sair() {
	const [saindo, setSaindo] = useState(false)
	return (
		<Botao
			variante="secundario"
			icone={LogOut}
			carregando={saindo}
			aoClicar={async () => {
				setSaindo(true)
				const { sair } = await import('@/lib/auth/sair')
				await sair()
			}}
		>
			{saindo ? 'Saindo…' : 'Sair'}
		</Botao>
	)
}

/**
 * O que fazer com o erro de leitura: tentar de novo relê as leituras da tela, sem recarregar a
 * página (anexo B, item 18). Recarregar voltava à splash, relia o perfil e apagava o cache de todas
 * as telas já lidas. Durante a releitura a tela volta ao esqueleto (`estadoDoCache`).
 */
function TentarDeNovo({ aoTentar = relerAsLeituras }: { aoTentar?: () => unknown }) {
	return (
		<Botao variante="secundario" icone={RotateCw} aoClicar={() => void aoTentar()}>
			Tentar de novo
		</Botao>
	)
}

/** Sem perfil, o que falhou foi o perfil, que a releitura das telas deixa de fora: relê ele. */
function TentarDeNovoOPerfil() {
	const { recarregar } = usePerfil()
	return <TentarDeNovo aoTentar={recarregar} />
}
