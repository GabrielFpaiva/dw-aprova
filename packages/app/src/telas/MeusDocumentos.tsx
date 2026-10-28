import { type ReactNode, useEffect, useRef } from 'react'
import type { EstadoCivil, ItemDosMeusDocumentos } from '../api/tipos'
import { type AcaoDoItem, acaoDoItem, rotuloDoTipo, textoDaSituacao, tomDaSituacao } from '../lib/documentos'
import { ESTADOS_CIVIS } from '../lib/estadoCivil'
import { Botao, BotaoLink } from '../ui/Botao'
import { CampoDeEscolha } from '../ui/CampoDeEscolha'
import { Carregando } from '../ui/Carregando'
import { ItemDeDocumento } from '../ui/ItemDeDocumento'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { Tela } from '../ui/Tela'

/** O texto embaixo do nome: o devolvido sem o motivo do revisor, e o que vai pelo corretor com o porquê. */
function explicacao(
	item: ItemDosMeusDocumentos,
	acao: AcaoDoItem | null,
	podeReenviar: boolean,
): string | null {
	if (acao === 'CORRETOR')
		return item.tipo === 'RG_CPF'
			? 'Esse documento volta pelo seu corretor, porque o rosto foi conferido com ele.'
			: 'Esse documento vai pelo seu corretor.'
	if (acao === 'ENVIAR_DE_NOVO') return 'Seu corretor explica o motivo.'
	if (acao === 'REENVIAR')
		return podeReenviar
			? 'Reenvie pela pré-aprovação.'
			: 'Seu corretor vai combinar com você como mandar de novo.'
	return null
}

/**
 * A chave de cada linha: o tipo e a ordem da vaga dentro do tipo, sempre (a API devolve as vagas na mesma ordem). Não
 * usa o `documentoId`: o devolvido com um envio no ar volta como `FALTA` sem documento, e a chave mudaria em qualquer
 * releitura no meio do envio, desmontando a linha (I1; reviews da #303).
 */
function comChave(itens: ItemDosMeusDocumentos[]): { item: ItemDosMeusDocumentos; chave: string }[] {
	const vistas = new Map<string, number>()
	return itens.map(item => {
		const n = vistas.get(item.tipo) ?? 0
		vistas.set(item.tipo, n + 1)
		return { item, chave: `${item.tipo}-${n}` }
	})
}

/** O cartão de cada documento e o do estado civil: branco com a sombra e o raio do card (task 117), sem o contorno. */
const CARTAO = 'flex flex-col gap-3 rounded-cartao bg-surface p-4 shadow-cartao'

type Props = {
	itens: ItemDosMeusDocumentos[] | undefined
	aoVoltar: () => void
	/** O envio de uma linha ("Enviar" ou "Enviar de novo"): a rota liga o envio de arquivo da 29, e a story um botão. */
	envio: (item: ItemDosMeusDocumentos, rotulo: string) => ReactNode
	/**
	 * O WhatsApp do corretor, ou o da DW quando ele não tem (I5): o que vai pelo corretor (I8) e o motivo da devolução.
	 * Sem ele (a negociação ainda não lida), nada de botão: a DW só aparece com o corretor sem WhatsApp confirmado.
	 */
	contato: { rotulo: string; link: string } | undefined
	/**
	 * O pedido do estado civil (task 106, C-D8): só com a chave na jornada e o estado civil ainda nulo. `valor` é a
	 * escolha de agora, ainda sem salvar. Sem esta prop, nada do cartão aparece.
	 */
	estadoCivil?: {
		valor: EstadoCivil | null
		aoMudar: (estadoCivil: EstadoCivil) => void
		aoSalvar: () => void
		/** Salvando: o campo é só leitura, e o botão gira. */
		ocupado?: boolean
	}
	/** O erro do pedido. Com o cartão, vai dentro dele; sem ele (o 409 que releu a jornada), solto no topo. */
	erroDoEstadoCivil?: string
	/** O que a tela diz a quem não vê: vai numa região `role="status"` que existe vazia desde o início. */
	anuncio?: string
	/**
	 * O aviso de quando a lista ou a jornada não pôde ser relida (`ui/SemSituacao`): o dado segue na tela, e o aviso diz
	 * que a situação pode ter mudado, com o "Tentar de novo" que relê.
	 */
	semSituacao?: ReactNode
	/**
	 * O modo consulta (task 119, C-C3): o cliente sem negociação lê os documentos da pré-aprovação. Sem envio e sem o
	 * corretor por item. O devolvido leva ao "Reenviar" só com `aoReenviar`, que a rota dá quando a jornada está numa tela
	 * de reenvio; sem ele (outro estado, ou a jornada ainda sem leitura), o texto diz que o corretor combina, sem botão.
	 */
	consulta?: { aoReenviar?: () => void }
}

/**
 * 20.1 · Meus documentos (`t31Doc`; o RG pelo corretor, `oIOwy`; o pedido do estado civil, `ya6Df`). A tela é pura: a
 * lista é a da API, uma linha por vaga, sem tipo fixo no código, e o que cada linha oferece vem do `acaoDoItem`.
 */
export function MeusDocumentos({
	itens,
	aoVoltar,
	envio,
	contato,
	estadoCivil,
	erroDoEstadoCivil,
	anuncio,
	semSituacao,
	consulta,
}: Props) {
	const titulo = useRef<HTMLHeadingElement>(null)
	const tinhaOCartao = useRef(false)
	const temOCartao = estadoCivil !== undefined
	// o cartão que some (salvou, ou o 409 mostrou que outro declarou) leva o botão focado: sem isto o foco cai no body
	useEffect(() => {
		if (tinhaOCartao.current && !temOCartao && document.activeElement === document.body)
			titulo.current?.focus({ preventScroll: true })
		tinhaOCartao.current = temOCartao
	}, [temOCartao])
	return (
		<Tela voltar={aoVoltar} passo="Minha compra">
			<div className="flex flex-col gap-3 px-6 pt-1 pb-6">
				<span role="status" className="sr-only">
					{anuncio}
				</span>
				<h1 ref={titulo} tabIndex={-1} className="font-bold text-ink text-titulo-menor outline-none">
					Meus documentos
				</h1>
				<p className="text-corpo text-ink-soft">
					{consulta
						? 'Os documentos que você mandou na pré-aprovação.'
						: 'O que a sua compra ainda pede, e o que você já mandou.'}
				</p>
				{estadoCivil && (
					<section aria-label="Estado civil" className={CARTAO}>
						<h2 className="font-bold text-apoio text-ink leading-tight">Falta o seu estado civil</h2>
						<p className="text-ink-soft text-nota">É ele que diz qual certidão a sua compra pede.</p>
						<CampoDeEscolha
							rotulo="Estado civil"
							valor={estadoCivil.valor}
							opcoes={ESTADOS_CIVIS}
							aoMudar={estadoCivil.aoMudar}
							somenteLeitura={estadoCivil.ocupado}
						/>
						{erroDoEstadoCivil && <LinhaDeErro>{erroDoEstadoCivil}</LinhaDeErro>}
						<Botao tamanho="pequeno" ocupado={estadoCivil.ocupado} onClick={estadoCivil.aoSalvar}>
							{estadoCivil.ocupado ? 'Salvando…' : 'Salvar estado civil'}
						</Botao>
					</section>
				)}
				{!estadoCivil && erroDoEstadoCivil && <LinhaDeErro>{erroDoEstadoCivil}</LinhaDeErro>}
				{semSituacao}
				{!itens && <Carregando texto="Carregando seus documentos…" />}
				{itens?.length === 0 && (
					<p className="text-apoio text-ink-soft">
						{consulta
							? 'Nenhum documento da pré-aprovação para mostrar.'
							: 'Nada para enviar agora. Seu corretor avisa se precisar.'}
					</p>
				)}
				{itens && itens.length > 0 && (
					<ul className="flex flex-col gap-3">
						{comChave(itens).map(({ item, chave }) => {
							const acao = acaoDoItem(item, consulta !== undefined)
							const texto = explicacao(item, acao, consulta?.aoReenviar !== undefined)
							return (
								<li key={chave} className={CARTAO}>
									<ItemDeDocumento
										nome={rotuloDoTipo(item.tipo)}
										situacao={textoDaSituacao(item.situacao)}
										tom={tomDaSituacao(item.situacao)}
										identidade={item.tipo === 'RG_CPF'}
									/>
									{texto &&
										(acao === 'ENVIAR_DE_NOVO' && contato ? (
											// o devolvido manda falar com o corretor: o texto leva ao WhatsApp (spec da 31; review da #303)
											<a
												href={contato.link}
												target="_blank"
												rel="noreferrer"
												aria-label={`${texto} ${contato.rotulo} no WhatsApp`}
												className="text-ink-soft text-nota underline"
											>
												{texto}
											</a>
										) : (
											<p className="text-ink-soft text-nota">{texto}</p>
										))}
									{/* um lugar só para o envio: o devolvido com o envio no ar volta como "falta", e trocar de lugar desmontaria o envio */}
									{(acao === 'ENVIAR' || acao === 'ENVIAR_DE_NOVO') &&
										envio(item, acao === 'ENVIAR' ? 'Enviar' : 'Enviar de novo')}
									{acao === 'REENVIAR' && consulta?.aoReenviar && (
										<Botao tamanho="pequeno" onClick={consulta.aoReenviar}>
											Reenviar
										</Botao>
									)}
									{acao === 'CORRETOR' && contato && (
										<BotaoLink
											href={contato.link}
											target="_blank"
											rel="noreferrer"
											variante="secundario"
											tamanho="pequeno"
										>
											{contato.rotulo}
										</BotaoLink>
									)}
								</li>
							)
						})}
					</ul>
				)}
			</div>
		</Tela>
	)
}
