import { User } from '@phosphor-icons/react'
import type { Ref } from 'react'

/**
 * `C2 · Camera Facial` (`J5NLw3`): a caixa `navy-deep` com o oval onde vai o rosto. Ligada, a câmera da frente
 * aparece espelhada atrás do oval; desligada, o rosto de exemplo. O vídeo não sai daqui: nada grava a selfie.
 */
export function CameraFacial({ ligada, video }: { ligada: boolean; video?: Ref<HTMLVideoElement> }) {
	return (
		<div className="relative mx-auto h-85 w-85.5 shrink-0 overflow-hidden rounded-3xl bg-navy-deep">
			{ligada ? (
				<video
					ref={video}
					playsInline
					muted
					autoPlay
					className="absolute inset-0 size-full -scale-x-100 object-cover"
				/>
			) : (
				<User
					size={96}
					weight="fill"
					aria-hidden="true"
					className="absolute top-26.25 left-30.75 text-camera-rosto"
				/>
			)}
			<span className="absolute top-7.5 left-19 h-60 w-47.5 rounded-full border-4 border-camera-oval" />
		</div>
	)
}
