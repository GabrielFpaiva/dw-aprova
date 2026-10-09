'use client'

import { FilePlus, FileText, Paperclip, Send, Upload } from 'lucide-react'
import { MAXIMO_DA_DESCRICAO, MAXIMO_DO_NOME, pedidoCompleto } from '@/lib/hub/documentoPersonalizado'
import { AreaDeTexto } from './AreaDeTexto'
import { Campo } from './Campo'
import { Dialogo } from './Dialogo'

export interface DialogoDoDocumentoPersonalizadoProps {
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704" */
	subtitulo: string
	nome: string
	descricao: string
	/** O nome do arquivo escolhido; nulo é pedido, sem anexo. */
	arquivo: string | null
	/**
	 * A vaga já existe: uma tentativa anterior a abriu e o envio do arquivo falhou depois (review da #222).
	 * Nome e descrição travam, porque a API não os edita, e a nova tentativa anexa nela.
	 */
	vagaAberta?: boolean
	limiteDeArquivoMb: number
	enviando?: boolean
	/** A recusa da API, acima do rodapé; o diálogo continua aberto. */
	erro?: string
	aoMudarNome?: (nome: string) => void
	aoMudarDescricao?: (descricao: string) => void
	aoEscolherArquivo?: (arquivo: File) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * O documento fora da lista padrão (task 89, reunião de 08/10), da B09 do corretor e da C02 do
 * correspondente. Nome e descrição sempre; o arquivo é opcional: sem ele, o documento fica **pedido**
 * (pendente na lista e na fila do corretor), com ele, já entra para revisão como os outros.
 *
 * Sem nó no pen: a casca é a do `Dialogo` compartilhado, e a área de envio é a do "Anexar novo
 * documento" da B09.
 */
export function DialogoDoDocumentoPersonalizado(props: DialogoDoDocumentoPersonalizadoProps) {
	const completo = pedidoCompleto({ nome: props.nome, descricao: props.descricao })
	const comArquivo = props.arquivo !== null
	const travado = props.enviando || props.vagaAberta
	return (
		<Dialogo
			topo={112}
			icone={FilePlus}
			tom="navy"
			titulo="Documento fora da lista"
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.enviando}
			aoCancelar={props.aoCancelar}
			rolavel
			primario={{
				rotulo: props.enviando ? 'Enviando…' : comArquivo ? 'Anexar documento' : 'Pedir documento',
				icone: comArquivo ? Paperclip : Send,
				carregando: props.enviando,
				desabilitado: !completo || props.enviando,
				dica: completo ? undefined : 'Dê um nome e diga o que o cliente precisa mandar',
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-dialogo-texto">
				{props.vagaAberta
					? 'O pedido já foi aberto com este nome e esta descrição, e falta só o arquivo: anexe de novo.'
					: 'Sem arquivo, o documento fica pedido: aparece na lista como pendente, e o corretor é avisado. Com o arquivo, ele já vai para revisão. Não conta nas levas e não trava o envio ao banco.'}
			</p>
			<Campo
				rotulo="Nome do documento"
				icone={FileText}
				maxLength={MAXIMO_DO_NOME}
				placeholder="Ex.: Declaração do empregador"
				value={props.nome}
				readOnly={travado}
				onChange={e => props.aoMudarNome?.(e.target.value)}
			/>
			<AreaDeTexto
				rotulo="O que o cliente precisa mandar"
				altura={88}
				maxLength={MAXIMO_DA_DESCRICAO}
				placeholder="Ex.: com o salário de setembro, assinada pelo RH"
				value={props.descricao}
				readOnly={travado}
				onChange={e => props.aoMudarDescricao?.(e.target.value)}
			/>
			<label
				className="dwhub-area-envio"
				data-slot="area-envio"
				onDragOver={e => e.preventDefault()}
				onDrop={e => {
					e.preventDefault()
					const arquivo = e.dataTransfer.files?.[0]
					if (arquivo && !props.enviando) props.aoEscolherArquivo?.(arquivo)
				}}
			>
				<input
					type="file"
					accept=".pdf,.jpg,.jpeg,.png"
					disabled={props.enviando}
					onChange={e => {
						const arquivo = e.target.files?.[0]
						if (arquivo) props.aoEscolherArquivo?.(arquivo)
					}}
				/>
				<Upload size={26} />
				<span>{props.arquivo ?? 'Opcional · arraste o arquivo ou clique para escolher'}</span>
				<small>PDF, JPG ou PNG · até {props.limiteDeArquivoMb} MB</small>
			</label>
		</Dialogo>
	)
}
