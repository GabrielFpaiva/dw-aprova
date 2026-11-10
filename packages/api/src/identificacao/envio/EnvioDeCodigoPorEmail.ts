import { CanalDoCodigo } from '@identificacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider, layoutDoEmail } from '@shared/email'
import { injectable } from 'tsyringe-neo'
import { EnvioDeCodigo } from './EnvioDeCodigo'

@injectable()
export class EnvioDeCodigoPorEmail extends EnvioDeCodigo {
	constructor(private readonly email: EmailProvider) {
		super()
	}

	async enviar(canal: CanalDoCodigo, destino: string, codigo: string): Promise<void> {
		if (canal !== CanalDoCodigo.EMAIL) throw new Error(`canal sem envio: ${canal}`)
		await this.email.enviar({
			para: destino,
			assunto: 'Seu código de acesso à DW Imóveis',
			...layoutDoEmail({
				titulo: 'Seu código de acesso',
				paragrafos: [
					'Use o código abaixo para entrar.',
					'Ele vale por 10 minutos. Se não foi você que pediu, ignore este e-mail.',
				],
				codigo,
			}),
		})
	}
}
