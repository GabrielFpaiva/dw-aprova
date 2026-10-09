import { linkDoWhatsApp } from '@/lib/hub/whatsapp'

export interface BotaoWhatsAppProps {
	telefone: string | null
	/**
	 * `botao` é o C · Botão secundário dos cabeçalhos (B08 `uXjXP`, B09 `x9P2b`); `link` é a célula
	 * "CONTATO" da B04 (`GEpDd`), só ícone e texto verdes.
	 */
	forma?: 'botao' | 'link'
	/**
	 * De quem é o número ("Ana Paula", "o corretor"): vai no nome acessível, para a tela com mais de um
	 * WhatsApp (o cliente e o corretor na C02) não ter dois links iguais para o leitor de tela.
	 */
	de?: string
	/** O texto visível, quando a tela tem mais de um WhatsApp ("WhatsApp do corretor", na C02). */
	rotulo?: string
}

/** A cor oficial do WhatsApp (guia da marca). */
const VERDE_DO_WHATSAPP = '#25D366'

/**
 * O logo oficial do WhatsApp (task 92, reunião de 08/10), no lugar do balão genérico do lucide. O desenho
 * é o glifo do Simple Icons (CC0), num quadrado de 24 como os ícones do lucide, para caber no mesmo lugar.
 */
export function IconeWhatsApp({ size = 18 }: { size?: number }) {
	return (
		<svg
			data-icone="whatsapp"
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill={VERDE_DO_WHATSAPP}
			aria-hidden="true"
			focusable="false"
		>
			<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
		</svg>
	)
}

/**
 * O nome acessível começa pelo texto visível (WCAG 2.5.3, rótulo no nome): quem usa comando de voz diz o que
 * vê. "WhatsApp de Ana Paula" quando o texto é só "WhatsApp"; "WhatsApp do corretor (Carlos)" quando a tela já
 * diz de quem (a C02 tem dois). Sem `de`, o texto visível basta.
 */
function nomeAcessivel(rotulo: string, de?: string): string | undefined {
	if (!de) return undefined
	return rotulo === 'WhatsApp' ? `WhatsApp de ${de}` : `${rotulo} (${de})`
}

/**
 * O WhatsApp de alguém (spec do Hub sem admin, Telas → Corretor; fase 1E, decisão 3; task 92: em toda
 * tela, de todo papel). Sem telefone utilizável não há botão: no cabeçalho a tela diz "sem telefone
 * cadastrado", como a spec pede, e na lista (`link`) fica o travessão do pen.
 */
export function BotaoWhatsApp({ telefone, forma = 'botao', de, rotulo = 'WhatsApp' }: BotaoWhatsAppProps) {
	const href = linkDoWhatsApp(telefone)
	if (!href)
		return forma === 'link' ? (
			<span>—</span>
		) : (
			<span className="dwhub-sem-telefone">sem telefone cadastrado</span>
		)
	const nome = nomeAcessivel(rotulo, de)
	return forma === 'link' ? (
		<a
			className="dwhub-link-whatsapp"
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			aria-label={nome}
			title={nome}
		>
			<IconeWhatsApp size={17} />
			{rotulo}
		</a>
	) : (
		<a
			className="dwhub-botao"
			data-slot="botao"
			data-variante="secundario"
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			aria-label={nome}
			title={nome}
		>
			<IconeWhatsApp size={18} />
			{rotulo}
		</a>
	)
}
