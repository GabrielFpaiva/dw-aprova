import UIKit
import Capacitor
import LocalAuthentication

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    // Bloqueio do Hub: Face ID (ou o código do aparelho) ao abrir e depois de 60 s em segundo plano.
    // O Hub mostra dado de cliente: quem pega o celular desbloqueado não entra sozinho.
    private let segundosAteTravar: TimeInterval = 60
    private var capa: UIView?
    private var destravado = false
    private var autenticando = false
    private var saiuEm: Date?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CAPBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    func sceneWillResignActive(_ scene: UIScene) {
        // o pedido do Face ID também tira o app de "ativo": nesse intervalo não se mexe na capa
        if autenticando { return }
        mostrarCapa()
        if destravado && saiuEm == nil { saiuEm = Date() }
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        if autenticando { return }
        let passouDoPrazo = saiuEm.map { Date().timeIntervalSince($0) > segundosAteTravar } ?? false
        if !destravado || passouDoPrazo {
            pedirBiometria()
        } else {
            saiuEm = nil
            esconderCapa()
        }
    }

    private func pedirBiometria() {
        let contexto = LAContext()
        var erro: NSError?
        // sem biometria nem código no aparelho não há com o que travar: o app abre
        guard contexto.canEvaluatePolicy(.deviceOwnerAuthentication, error: &erro) else {
            liberar()
            return
        }
        mostrarCapa()
        autenticando = true
        contexto.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Abrir o DW Hub") { ok, _ in
            DispatchQueue.main.async {
                self.autenticando = false
                if ok { self.liberar() }
            }
        }
    }

    private func liberar() {
        destravado = true
        saiuEm = nil
        esconderCapa()
    }

    private func mostrarCapa() {
        guard capa == nil, let janela = window else { return }
        let vista = UIView(frame: janela.bounds)
        vista.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        vista.backgroundColor = UIColor(red: 0.043, green: 0.106, blue: 0.2, alpha: 1)
        let botao = UIButton(type: .system)
        botao.setTitle("Desbloquear o DW Hub", for: .normal)
        botao.setTitleColor(.white, for: .normal)
        botao.titleLabel?.font = .boldSystemFont(ofSize: 18)
        botao.addTarget(self, action: #selector(tentarDeNovo), for: .touchUpInside)
        botao.translatesAutoresizingMaskIntoConstraints = false
        vista.addSubview(botao)
        NSLayoutConstraint.activate([
            botao.centerXAnchor.constraint(equalTo: vista.centerXAnchor),
            botao.centerYAnchor.constraint(equalTo: vista.centerYAnchor),
        ])
        janela.addSubview(vista)
        capa = vista
    }

    private func esconderCapa() {
        capa?.removeFromSuperview()
        capa = nil
    }

    @objc private func tentarDeNovo() {
        if !autenticando { pedirBiometria() }
    }
}
