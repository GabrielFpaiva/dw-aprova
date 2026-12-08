import {
	CaretRight,
	ChatCircleDots,
	EnvelopeSimple,
	FileText,
	HouseLine,
	type Icon,
	IdentificationCard,
	Phone,
	Wallet,
} from '@phosphor-icons/react'
import type { MeusDados, SituacaoDaExclusao } from '../api/tipos'
import { BarraDeBaixo } from '../ui/BarraDeBaixo'
import { Botao } from '../ui/Botao'
import { Carregando } from '../ui/Carregando'
import { LinhaDeErro } from '../ui/LinhaDeErro'

const RENDA: Record<NonNullable<MeusDados['renda']>['tipo'], string> = {
	FORMAL: 'Com carteira assinada',
	INFORMAL: 'Sem carteira assinada',
	FORMAL_E_INFORMAL: 'As duas',
}

const reais = (centavos: number) =>
	(centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** "Sem carteira assinada", e o valor junto só quando houver (o app grava só o tipo). */
export function rendaDoPerfil(renda: MeusDados['renda']): string | null {
	if (!renda) return null
	const tipo = RENDA[renda.tipo] ?? null
	const valor = renda.valorMensalCentavos !== null ? reais(renda.valorMensalCentavos) : null
	return [tipo, valor].filter(Boolean).join(' · ') || null
}

/** O que o cliente lê de cada situação do pedido de exclusão (nunca o texto interno da equipe). */
const TEXTO_DA_EXCLUSAO: Record<SituacaoDaExclusao, { titulo: string; texto: string }> = {
	RECEBIDO: {
		titulo: 'Pedido recebido',
		texto: 'Recebemos o seu pedido de exclusão da conta e dos dados. A equipe da DW vai analisar.',
	},
	EM_ANALISE: {
		titulo: 'Em análise',
		texto: 'A equipe da DW está analisando o seu pedido de exclusão da conta e dos dados.',
	},
	CONCLUIDO: { titulo: 'Concluído', texto: 'O seu pedido de exclusão da conta e dos dados foi concluído.' },
	MANTIDO_POR_OBRIGACAO_LEGAL: {
		titulo: 'Dados mantidos por obrigação legal',
		texto:
			'Analisamos o seu pedido. Alguns dados precisam ser mantidos por obrigação legal. A equipe da DW entra em contato para explicar.',
	},
	ENCERRADO: { titulo: '', texto: '' },
}

/** A exclusão da conta (Apple 5.1.1(v)): o estado vive na rota; a tela só desenha. `ENCERRADO` deixa pedir de novo. */
export type ExclusaoDaConta = {
	pedido: { situacao: SituacaoDaExclusao } | null | undefined
	/** A segunda etapa: o texto claro e o "Confirmar". */
	confirmando: boolean
	excluindo: boolean
	erro: string | null
	aoPedir: () => void
	aoCancelar: () => void
	aoConfirmar: () => void
}

const ICONE_DA_LINHA: Record<string, Icon> = {
	CPF: IdentificationCard,
	Telefone: Phone,
	'E-mail': EnvelopeSimple,
	'Renda informada': Wallet,
}

/**
 * 22 · Perfil (`zi0KG`, redesenhado na task 116): o topo `navy-soft` com o nome e a cliente02, o cartão "Seus dados" (campo
 * nulo some, sem nível e sem análise mensal, task 31 decisão 6), os atalhos e o "Sair". Atalhos para o que já existe
 * no app; editar dados e notificações ficam fora.
 */
export function Perfil({
	dados,
	aoIr,
	aoAbrirDocumentos,
	aoAbrirDuda,
	aoSair,
	saindo,
	exclusao,
}: {
	dados: MeusDados | undefined
	aoIr: (caminho: string) => void
	aoAbrirDocumentos: () => void
	/** Ausente com o chat desligado na API. */
	aoAbrirDuda?: () => void
	aoSair: () => void
	saindo: boolean
	exclusao: ExclusaoDaConta
}) {
	const situacao = exclusao.pedido?.situacao
	const aberto = situacao !== undefined && situacao !== 'ENCERRADO'
	const linhas = (
		dados
			? [
					['CPF', dados.cpfMascarado],
					['Telefone', dados.telefone],
					['E-mail', dados.email],
					['Renda informada', rendaDoPerfil(dados.renda)],
				]
			: []
	).filter((l): l is [string, string] => Boolean(l[1]))
	const atalhos: { icone: Icon; texto: string; aoTocar: () => void }[] = [
		{ icone: FileText, texto: 'Meus documentos', aoTocar: aoAbrirDocumentos },
		{ icone: HouseLine, texto: 'Minha compra', aoTocar: () => aoIr('/minha-compra') },
		...(aoAbrirDuda
			? [{ icone: ChatCircleDots, texto: 'Tirar dúvida com a Duda', aoTocar: aoAbrirDuda }]
			: []),
	]
	return (
		<main className="flex h-full flex-col bg-bg-warm">
			<header className="topo-seguro shrink-0 rounded-b-topo bg-navy-soft">
				<div className="relative min-h-32 overflow-hidden">
					<div className="relative z-10 mr-36 flex flex-col gap-1.5 break-words px-6 pt-3 pb-3">
						<h1 className="sr-only">Perfil</h1>
						{dados ? (
							dados.nome && <p className="font-extrabold text-ink text-titulo-do-dialogo">{dados.nome}</p>
						) : (
							<Carregando texto="Carregando seus dados…" className="items-start py-0" />
						)}
						<p className="font-medium text-ink-soft text-nota">Cliente DW</p>
					</div>
					<img
						src="/mascote/cliente-perfil.png"
						alt=""
						className="absolute right-0 bottom-0 h-32 w-35 object-contain object-bottom"
					/>
				</div>
			</header>
			<div data-rola className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pt-4 pb-3">
				{linhas.length > 0 && (
					<section className="rounded-cartao bg-surface px-4.5 py-4 shadow-cartao">
						<h2 className="font-bold text-campo text-ink">Seus dados</h2>
						<dl className="mt-0.5 flex flex-col divide-y divide-divider">
							{linhas.map(([rotulo, valor]) => {
								const Icone = ICONE_DA_LINHA[rotulo]
								return (
									<div key={rotulo} className="flex items-center gap-3.5 py-2">
										<Icone size={24} aria-hidden="true" className="shrink-0 text-green-dark" />
										<div className="flex min-w-0 flex-1 flex-col gap-px">
											<dt className="font-medium text-ink-mute text-legenda">{rotulo}</dt>
											<dd className="font-semibold text-corpo text-ink">{valor}</dd>
										</div>
									</div>
								)
							})}
						</dl>
					</section>
				)}
				<section className="rounded-cartao bg-surface px-4.5 py-4 shadow-cartao">
					<h2 className="font-bold text-campo text-ink">Atalhos</h2>
					<ul className="mt-0.5 flex flex-col divide-y divide-divider">
						{atalhos.map(({ icone: Icone, texto, aoTocar }) => (
							<li key={texto}>
								<button
									type="button"
									onClick={aoTocar}
									className="flex w-full items-center gap-3.5 py-2.5 text-left"
								>
									<Icone size={24} aria-hidden="true" className="shrink-0 text-green-dark" />
									<span className="flex-1 font-semibold text-corpo text-ink">{texto}</span>
									<CaretRight weight="bold" size={22} aria-hidden="true" className="shrink-0 text-ink-mute" />
								</button>
							</li>
						))}
					</ul>
				</section>
				{aberto && (
					<section className="rounded-cartao bg-surface px-4.5 py-4 shadow-cartao">
						<h2 className="font-bold text-campo text-ink">Exclusão da conta</h2>
						<p className="mt-1 font-semibold text-corpo text-ink">{TEXTO_DA_EXCLUSAO[situacao].titulo}</p>
						<p className="mt-0.5 font-medium text-corpo text-ink-soft">{TEXTO_DA_EXCLUSAO[situacao].texto}</p>
					</section>
				)}
				{!aberto && exclusao.confirmando && (
					<section className="flex flex-col gap-3 rounded-cartao bg-surface px-4.5 py-4 shadow-cartao">
						<h2 className="font-bold text-campo text-ink">Excluir a conta e os dados?</h2>
						<p className="font-medium text-corpo text-ink-soft">
							A equipe da DW vai analisar o seu pedido. Nada é apagado na hora, e você sai da conta neste
							aparelho.
						</p>
						<p className="font-medium text-corpo text-ink-soft">
							Alguns dados podem ser mantidos por obrigação legal, como os de uma compra em andamento, de um
							processo na Caixa ou de um contrato. A equipe explica o que ficou e o porquê.
						</p>
						{exclusao.erro && <LinhaDeErro>{exclusao.erro}</LinhaDeErro>}
						<Botao variante="primario" ocupado={exclusao.excluindo} onClick={exclusao.aoConfirmar}>
							Confirmar pedido de exclusão
						</Botao>
						<Botao variante="secundario" onClick={exclusao.aoCancelar}>
							Voltar
						</Botao>
					</section>
				)}
				<div className="mt-auto flex flex-col gap-3 pt-1">
					{!aberto && !exclusao.confirmando && (
						<Botao variante="secundario" onClick={exclusao.aoPedir}>
							Excluir minha conta e dados
						</Botao>
					)}
					<Botao variante="secundario" ocupado={saindo} onClick={aoSair}>
						Sair
					</Botao>
				</div>
			</div>
			<BarraDeBaixo ativa="perfil" aoIr={aoIr} />
		</main>
	)
}
