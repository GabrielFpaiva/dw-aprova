import type { ReactNode } from 'react'
import type { ItemDosMeusDocumentos } from '../api/tipos'
import { type AcaoDoItem, acaoDoItem, rotuloDoTipo, textoDaSituacao, tomDaSituacao } from '../lib/documentos'
import { BotaoLink } from '../ui/Botao'
import { ItemDeDocumento } from '../ui/ItemDeDocumento'
import { Tela } from '../ui/Tela'

/** O texto embaixo do nome: o devolvido sem o motivo do revisor, e o que vai pelo corretor com o porquê. */
function explicacao(item: ItemDosMeusDocumentos, acao: AcaoDoItem | null): string | null {
	if (acao === 'CORRETOR')
		return item.tipo === 'RG_CPF'
			? 'Esse documento volta pelo seu corretor, porque o rosto foi conferido com ele.'
			: 'Esse documento vai pelo seu corretor.'
	if (acao === 'ENVIAR_DE_NOVO') return 'Seu corretor explica o motivo.'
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
}

/**
 * 20.1 · Meus documentos (`t31Doc`; o RG pelo corretor, `oIOwy`). A tela é pura: a lista é a da API, uma linha por
 * vaga, sem tipo fixo no código, e o que cada linha oferece vem do `acaoDoItem`.
 */
export function MeusDocumentos({ itens, aoVoltar, envio, contato }: Props) {
	return (
		<Tela voltar={aoVoltar} rotuloDaBarra="Minha compra">
			<div className="flex flex-col gap-3 px-6 pt-1 pb-6">
				<h1 className="font-bold text-ink text-titulo-menor">Meus documentos</h1>
				<p className="text-corpo text-ink-soft">O que a sua compra ainda pede, e o que você já mandou.</p>
				{!itens && (
					<p aria-busy="true" className="text-apoio text-ink-mute">
						Carregando seus documentos…
					</p>
				)}
				{itens?.length === 0 && (
					<p className="text-apoio text-ink-soft">Nada para enviar agora. Seu corretor avisa se precisar.</p>
				)}
				{itens && itens.length > 0 && (
					<ul className="flex flex-col gap-3">
						{comChave(itens).map(({ item, chave }) => {
							const acao = acaoDoItem(item)
							const texto = explicacao(item, acao)
							return (
								<li
									key={chave}
									className="flex flex-col gap-3 rounded-2xl bg-surface p-4 outline-2 outline-divider -outline-offset-2"
								>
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
