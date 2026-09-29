import { CarregandoARota } from '@/components/hub/Esqueleto'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'

/** A rota a caminho: o esqueleto da tela que vem (anexo B, item 62). */
export default function Carregando() {
	return <CarregandoARota forma={ESQUELETO_DA_TELA.EMPREENDIMENTO} />
}
