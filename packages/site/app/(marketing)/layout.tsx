import type { ReactNode } from 'react'
import { ChatDaDuda } from '@/components/chat/ChatDaDuda'
import { ProvedorDeMovimento } from '@/components/motion/ProvedorDeMovimento'
import { SCRIPT_DE_MOVIMENTO } from '@/lib/movimento'

/**
 * As rotas da landing. O script em linha decide o movimento antes da primeira pintura (ver
 * `lib/movimento.ts`); o provedor confirma a classe na hidratação. O Hub (`/dwhub`) fica de fora dos dois.
 */
export default function LayoutDaLanding({ children }: { children: ReactNode }) {
	return (
		<>
			<script
				// biome-ignore lint/security/noDangerouslySetInnerHtml: texto fixo do próprio código, sem entrada de ninguém
				dangerouslySetInnerHTML={{ __html: SCRIPT_DE_MOVIMENTO }}
			/>
			<ProvedorDeMovimento>{children}</ProvedorDeMovimento>
			<ChatDaDuda />
		</>
	)
}
