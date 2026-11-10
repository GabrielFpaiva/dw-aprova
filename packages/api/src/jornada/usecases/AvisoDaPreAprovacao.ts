import type { DesfechoDaPreAprovacao } from '@jornada/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider, layoutDoEmail, urlDoApp } from '@shared/email'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'

const TEXTOS: Record<DesfechoDaPreAprovacao, { assunto: string; titulo: string; paragrafos: string[] }> = {
	APROVADA: {
		assunto: 'Sua pré-aprovação saiu',
		titulo: 'Sua pré-aprovação saiu',
		paragrafos: [
			'Boa notícia: seus documentos foram aprovados.',
			'Abra o aplicativo da DW Imóveis para ver o resultado.',
		],
	},
	LIBERADA: {
		assunto: 'Sua conta está liberada',
		titulo: 'Sua conta está liberada',
		paragrafos: [
			'Depois da conversa com a sua corretora, sua conta foi liberada.',
			'Abra o aplicativo da DW Imóveis para ver o resultado.',
		],
	},
	PENDENTE: {
		assunto: 'Um documento precisa ser reenviado',
		titulo: 'Um documento precisa ser reenviado',
		paragrafos: [
			'Um dos documentos que você mandou precisa ser reenviado.',
			'Abra o aplicativo da DW Imóveis para ver qual e mandar de novo.',
		],
	},
	IDENTIDADE_DEVOLVIDA: {
		assunto: 'Um documento precisa ser reenviado',
		titulo: 'Um documento precisa ser reenviado',
		paragrafos: [
			'Precisamos confirmar o seu documento de identidade de novo.',
			'Abra o aplicativo da DW Imóveis para continuar.',
		],
	},
	RECUSADA: {
		assunto: 'Sobre a sua pré-aprovação',
		titulo: 'Sobre a sua pré-aprovação',
		paragrafos: [
			'Por enquanto não conseguimos concluir a sua pré-aprovação.',
			'Sua corretora vai falar com você.',
		],
	},
}

/**
 * O e-mail do resultado da pré-aprovação ao cliente (task 29, frente 4, R7: a 05G promete "a gente avisa"). Sai
 * depois do commit e nunca lança: e-mail que falha vai para o log, e a decisão fica. No layout da DW, com o botão
 * "Abrir o app" (`urlDoApp`, decisão do P.O. na task 119): aponta para o app publicado (`URL_PADRAO_DO_APP`), o
 * `APP_URL` opcional sobrescreve, e um `APP_URL` sem `http(s)://` tira o botão; a frase do corpo basta sozinha.
 */
@injectable()
export class AvisoDaPreAprovacao {
	constructor(private readonly email: EmailProvider) {}

	async enviar(para: string | null, desfecho: DesfechoDaPreAprovacao): Promise<void> {
		if (!para) return
		const { assunto, titulo, paragrafos } = TEXTOS[desfecho]
		const url = urlDoApp()
		const { html, texto } = layoutDoEmail({
			titulo,
			paragrafos,
			acao: url ? { texto: 'Abrir o app', url } : undefined,
		})
		const envio = await tryCatchAsync(() => this.email.enviar({ para, assunto, html, texto }))
		if (envio.error) {
			console.error(`[pre-aprovacao] o e-mail do desfecho ${desfecho} não saiu\n${erroParaOLog(envio.error)}`)
		}
	}
}
