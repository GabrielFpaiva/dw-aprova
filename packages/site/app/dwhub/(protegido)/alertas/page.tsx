import { redirect } from 'next/navigation'

/** Os alertas por e-mail (a G04) viraram a seção Preferências do Meu perfil (task 124): o link antigo leva para lá. */
export default function AlertasPage() {
	redirect('/dwhub/perfil')
}
