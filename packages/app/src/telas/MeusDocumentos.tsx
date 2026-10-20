import type { ReactNode } from 'react'
import type { ItemDosMeusDocumentos } from '../api/tipos'
import { type AcaoDoItem, acaoDoItem, rotuloDoTipo, TEXTO_DA_SITUACAO } from '../lib/documentos'
import { BotaoLink } from '../ui/Botao'
import { ItemDeDocumento, type TomDoDocumento } from '../ui/ItemDeDocumento'
import { Tela } from '../ui/Tela'

const TOM: Record<ItemDosMeusDocumentos['situacao'], TomDoDocumento> = {
	FALTA: 'falta',
	DEVOLVIDO: 'devolvido',
	EM_REVISAO: 'revisao',
	APROVADO: 'aprovado',
}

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
 * A chave de cada linha: o documento que a ocupa, ou a vaga vazia pela ordem dentro do tipo (os dois contracheques
 * que faltam, I1). O erro do envio fica na linha certa quando a lista relê.
 */
function comChave(itens: ItemDosMeusDocumentos[]): { item: ItemDosMeusDocumentos; chave: string }[] {
	const vazias = new Map<string, number>()
	return itens.map(item => {
		if (item.documentoId) return { item, chave: item.documentoId }
		const n = vazias.get(item.tipo) ?? 0
		vazias.set(item.tipo, n + 1)
		return { item, chave: `${item.tipo}-vaga-${n}` }
	})
}

type Props = {
	itens: ItemDosMeusDocumentos[] | undefined
	aoVoltar: () => void
	/** O envio de uma linha ("Enviar" ou "Enviar de novo"): a rota liga o envio de arquivo da 29, e a story um botão. */
	envio: (item: ItemDosMeusDocumentos, rotulo: string) => ReactNode
	/** O WhatsApp do corretor, ou o da DW quando ele não tem (I5): o que vai pelo corretor (I8). */
	contato: { rotulo: string; link: string }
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
										situacao={TEXTO_DA_SITUACAO[item.situacao]}
										tom={TOM[item.situacao]}
										identidade={item.tipo === 'RG_CPF'}
									/>
									{texto && <p className="text-ink-soft text-nota">{texto}</p>}
									{acao === 'ENVIAR' && envio(item, 'Enviar')}
									{acao === 'ENVIAR_DE_NOVO' && envio(item, 'Enviar de novo')}
									{acao === 'CORRETOR' && (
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
