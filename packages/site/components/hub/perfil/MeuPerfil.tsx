import { Check, Phone } from 'lucide-react'
import { somenteDigitos } from '@/lib/hub/cadastroDeCliente'
import { mascararWhatsapp } from '@/lib/hub/conviteDeCorretor'
import { Botao } from '../Botao'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { Colunas } from '../Colunas'
import { ListaDados } from '../ListaDados'
import type { AreaHub } from '../Navbar'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'

export interface MeuPerfilProps {
	iniciais: string
	/** O menu de quem abre: a tela é de todo papel interno. */
	areas?: AreaHub[]
	nome: string
	email: string
	/** Já legível ("Correspondente"). */
	papel: string
	/** O que está no campo, com a máscara. */
	whatsapp: string
	/** O número gravado, só dígitos; nulo para quem ainda não informou. */
	salvo?: string | null
	salvando?: boolean
	erro?: string
	aoMudarWhatsapp?: (valor: string) => void
	aoSalvar?: () => void
}

/** Com DDD: o `TelefoneSchema` da API pede 10 ou 11 dígitos (a máscara não deixa passar de 11). */
export function whatsappDoPerfilCompleto(valor: string): boolean {
	return somenteDigitos(valor).length >= 10
}

/**
 * Meu perfil (task 92, reunião de 08/10): onde quem já tinha conta informa o próprio WhatsApp, sem
 * obrigar — quem entra depois o informa no aceite do convite. O pen não desenha a tela; ela usa a casca
 * da G04 (cabeçalho com o salvar, painel de dados e a lateral de 400).
 */
export function MeuPerfil(props: MeuPerfilProps) {
	const pronto = whatsappDoPerfilCompleto(props.whatsapp) && somenteDigitos(props.whatsapp) !== props.salvo
	return (
		<TelaHub navbar={{ ativa: 'visao-geral', areas: props.areas, iniciais: props.iniciais }}>
			<Cabecalho titulo="Meu perfil" subtitulo="Vale só para o seu usuário.">
				<Botao
					variante="primario"
					icone={Check}
					// o andamento vai no `carregando`, não no `desabilitado`: o botão desligado perderia o foco
					desabilitado={!pronto && !props.salvando}
					carregando={props.salvando}
					aoClicar={props.aoSalvar}
				>
					{props.salvando ? 'Salvando…' : 'Salvar WhatsApp'}
				</Botao>
			</Cabecalho>
			<Colunas
				larguraLateral={400}
				lateral={
					<Painel titulo="Seus dados" subtitulo="Quem muda nome e papel é o Gerente">
						<ListaDados
							dados={[
								{ rotulo: 'Nome', valor: props.nome },
								{ rotulo: 'E-mail', valor: props.email },
								{ rotulo: 'Papel', valor: props.papel },
							]}
						/>
					</Painel>
				}
			>
				<Painel titulo="WhatsApp" subtitulo="O contato rápido da equipe e dos clientes com você">
					<Campo
						rotulo="WhatsApp"
						icone={Phone}
						type="tel"
						inputMode="numeric"
						autoComplete="tel-national"
						placeholder="(83) 9 9912-4477"
						ajuda="Com DDD. Não é obrigatório, mas sem ele ninguém fala com você pelo Hub."
						value={props.whatsapp}
						readOnly={props.salvando}
						// a máscara do aceite do convite: tira o 55 de quem cola o número copiado do WhatsApp (review da #221)
						onChange={e => props.aoMudarWhatsapp?.(mascararWhatsapp(e.target.value, props.whatsapp))}
					/>
					{props.salvo ? (
						<p className="dwhub-dialogo-explicacao">
							Gravado: <BotaoWhatsApp telefone={props.salvo} forma="link" />
						</p>
					) : null}
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
