import { CanalDoCodigo } from '@identificacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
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
			html: `<p>Seu código de acesso é <strong style="font-size:20px;letter-spacing:4px">${codigo}</strong>.</p>
<p>Ele vale por 10 minutos. Se não foi você que pediu, ignore este e-mail.</p>`,
		})
	}
}
