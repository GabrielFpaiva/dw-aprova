import { MessageCircle } from 'lucide-react'
import { linkDoWhatsApp } from '@/lib/hub/whatsapp'

export interface BotaoWhatsAppProps {
	telefone: string | null
	/**
	 * `botao` é o C · Botão secundário dos cabeçalhos (B08 `uXjXP`, B09 `x9P2b`); `link` é a célula
	 * "CONTATO" da B04 (`GEpDd`), só ícone e texto verdes.
	 */
	forma?: 'botao' | 'link'
}

/**
 * O WhatsApp do cliente (spec do Hub sem admin, Telas → Corretor; fase 1E, decisão 3). Sem telefone
 * utilizável não há botão: no cabeçalho a tela diz "sem telefone cadastrado", como a spec pede, e
 * na lista (`link`) fica o travessão do pen.
 */
export function BotaoWhatsApp({ telefone, forma = 'botao' }: BotaoWhatsAppProps) {
	const href = linkDoWhatsApp(telefone)
	if (!href)
		return forma === 'link' ? (
			<span>—</span>
		) : (
			<span className="dwhub-sem-telefone">sem telefone cadastrado</span>
		)
	return forma === 'link' ? (
		<a className="dwhub-link-whatsapp" href={href} target="_blank" rel="noopener noreferrer">
			<MessageCircle size={17} />
			WhatsApp
		</a>
	) : (
		<a
			className="dwhub-botao"
			data-slot="botao"
			data-variante="secundario"
			href={href}
			target="_blank"
			rel="noopener noreferrer"
		>
			<MessageCircle size={18} />
			WhatsApp
		</a>
	)
}
