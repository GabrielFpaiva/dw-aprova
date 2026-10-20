import type { DesfechoDaPreAprovacao } from '@jornada/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'

const TEXTOS: Record<DesfechoDaPreAprovacao, { assunto: string; html: string }> = {
	APROVADA: {
		assunto: 'Sua pré-aprovação saiu',
		html: '<p>Boa notícia: seus documentos foram aprovados.</p><p>Abra o aplicativo da DW Imóveis para criar o seu acesso.</p>',
	},
	LIBERADA: {
		assunto: 'Sua conta está liberada',
		html: '<p>Depois da conversa com a sua corretora, sua conta foi liberada.</p><p>Abra o aplicativo da DW Imóveis para criar o seu acesso.</p>',
	},
	PENDENTE: {
		assunto: 'Um documento precisa ser reenviado',
		html: '<p>Um dos documentos que você mandou precisa ser reenviado.</p><p>Abra o aplicativo da DW Imóveis para ver qual e mandar de novo.</p>',
	},
	IDENTIDADE_DEVOLVIDA: {
		assunto: 'Um documento precisa ser reenviado',
		html: '<p>Precisamos confirmar o seu documento de identidade de novo.</p><p>Abra o aplicativo da DW Imóveis para continuar.</p>',
	},
	RECUSADA: {
		assunto: 'Sobre a sua pré-aprovação',
		html: '<p>Por enquanto não conseguimos concluir a sua pré-aprovação.</p><p>Sua corretora vai falar com você.</p>',
	},
}

/**
 * O e-mail do resultado da pré-aprovação ao cliente (task 29, frente 4, R7: a 05G promete "a gente avisa"). Sai
 * depois do commit e nunca lança: e-mail que falha vai para o log, e a decisão fica.
 */
@injectable()
export class AvisoDaPreAprovacao {
	constructor(private readonly email: EmailProvider) {}

	async enviar(para: string | null, desfecho: DesfechoDaPreAprovacao): Promise<void> {
		if (!para) return
		const texto = TEXTOS[desfecho]
		const envio = await tryCatchAsync(() =>
			this.email.enviar({ para, assunto: texto.assunto, html: texto.html }),
		)
		if (envio.error) {
			console.error(`[pre-aprovacao] o e-mail do desfecho ${desfecho} não saiu\n${erroParaOLog(envio.error)}`)
		}
	}
}
