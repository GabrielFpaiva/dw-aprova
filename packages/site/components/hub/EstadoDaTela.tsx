'use client'

import { LogOut, type LucideIcon, RotateCw } from 'lucide-react'
import { useState } from 'react'
import type { DesenhoDoEsqueleto, FormaDaTela } from '@/lib/hub/esqueleto'
import { motivoDaFalha, textoDaFalhaDeLeitura } from '@/lib/hub/falhas'
import { Botao } from './Botao'
import { Esqueleto, EsqueletoDePainel } from './Esqueleto'
import type { NavbarProps } from './Navbar'
import { TelaHub } from './TelaHub'

/**
 * Carregando ou erro de uma tela do Hub, dentro do mesmo quadro. Carregando segue o G03: a navbar
 * fica e só o corpo vira esqueleto, com a `forma` da tela que vai chegar (`lib/hub/esqueleto.ts`:
 * a tela passa o seu desenho de `ESQUELETO_DA_TELA`, ou só a forma).
 */
export function EstadoDaTela({
	navbar,
	erro,
	forma,
}: {
	navbar: Omit<NavbarProps, 'acao'> & { acao?: { rotulo: string; icone: LucideIcon } }
	erro?: Error
	forma?: FormaDaTela | DesenhoDoEsqueleto
}) {
	// Carregando e erro não agem: a ação da navbar aparece, mas desenhada desabilitada.
	const acao = navbar.acao
		? { rotulo: navbar.acao.rotulo, icone: navbar.acao.icone, desabilitado: true as const }
		: undefined
	return (
		<TelaHub navbar={{ ...navbar, acao }}>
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
 * Carregando ou erro antes de saber quem está no Hub (o perfil relendo, no `ExigePapel`): o quadro da
 * tela sem a navbar. Com ela, a navbar sem papel cairia no menu do administrador — e um corretor o
 * veria por um instante, ou de vez, no erro.
 */
export function EstadoSemPerfil({ erro }: { erro?: boolean }) {
	return (
		<div className="dwhub-tela">
			<div className="dwhub-tela-corpo">
				{erro ? (
					<div className="dwhub-estado-erro" role="alert">
						<p className="dwhub-estado">Não foi possível carregar o seu perfil.</p>
						{/* Conta desativada ou sessão sem perfil: sem o Sair, a pessoa ficava presa aqui. */}
						<div className="dwhub-acoes-linha">
							<TentarDeNovo />
							<Sair />
						</div>
					</div>
				) : (
					<div role="status">
						<span className="dwhub-sr">Carregando…</span>
						<Esqueleto />
					</div>
				)}
			</div>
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
function FalhaDaLeitura({ erro, classe = 'dwhub-estado' }: { erro: Error; classe?: string }) {
	const { texto, tentarDeNovo } = textoDaFalhaDeLeitura(motivoDaFalha(erro))
	return (
		<div className="dwhub-estado-erro" role="alert">
			<p className={classe}>{texto}</p>
			{tentarDeNovo ? <TentarDeNovo /> : null}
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
 * O que fazer com o erro de leitura: tentar de novo recarrega a página (o cache do SWR também), em
 * vez de só pedir que a pessoa descubra o F5 sozinha.
 */
function TentarDeNovo() {
	return (
		<Botao variante="secundario" icone={RotateCw} aoClicar={() => window.location.reload()}>
			Tentar de novo
		</Botao>
	)
}
