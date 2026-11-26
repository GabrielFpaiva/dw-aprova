package br.com.dwimoveisjp.hub;

import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

/**
 * Bloqueio do Hub, o mesmo do Face ID do iOS (SceneDelegate.swift): biometria ou o PIN do aparelho ao abrir e depois de
 * 60 s em segundo plano. O Hub mostra dado de cliente: quem pega o celular desbloqueado não entra sozinho.
 */
public class MainActivity extends BridgeActivity {

    private static final long MS_ATE_TRAVAR = 60_000;
    private static final int AUTENTICADORES =
        BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    private BiometricPrompt prompt;
    private View capa;
    private boolean destravado = false;
    private boolean autenticando = false;
    private long saiuEm = 0;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // a miniatura da lista de apps recentes também mostraria o cliente
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) setRecentsScreenshotEnabled(false);
        // voltar volta a página anterior do Hub; na primeira, sai para o fundo (sem isto, o voltar fecharia o app)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge.getWebView().canGoBack()) bridge.getWebView().goBack();
                else moveTaskToBack(true);
            }
        });
        prompt = new BiometricPrompt(this, ContextCompat.getMainExecutor(this), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                autenticando = false;
                liberar();
            }

            @Override
            public void onAuthenticationError(int codigo, @NonNull CharSequence texto) {
                // cancelou ou errou demais: a capa fica, com o botão para tentar de novo
                autenticando = false;
            }
        });
    }

    @Override
    public void onPause() {
        super.onPause();
        // a tela do PIN é outra activity e também pausa esta: nesse intervalo não se mexe na capa
        if (autenticando) return;
        mostrarCapa();
        if (destravado && saiuEm == 0) saiuEm = SystemClock.elapsedRealtime();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (autenticando) return;
        boolean passouDoPrazo = saiuEm != 0 && SystemClock.elapsedRealtime() - saiuEm > MS_ATE_TRAVAR;
        if (!destravado || passouDoPrazo) {
            pedirBiometria();
        } else {
            saiuEm = 0;
            esconderCapa();
        }
    }

    private void pedirBiometria() {
        // sem biometria nem PIN no aparelho não há com o que travar: o app abre
        if (BiometricManager.from(this).canAuthenticate(AUTENTICADORES) != BiometricManager.BIOMETRIC_SUCCESS) {
            liberar();
            return;
        }
        mostrarCapa();
        autenticando = true;
        prompt.authenticate(
            new BiometricPrompt.PromptInfo.Builder().setTitle("Abrir o DW Hub").setAllowedAuthenticators(AUTENTICADORES).build()
        );
    }

    private void liberar() {
        destravado = true;
        saiuEm = 0;
        esconderCapa();
    }

    private void mostrarCapa() {
        if (capa != null) return;
        FrameLayout vista = new FrameLayout(this);
        vista.setBackgroundColor(Color.rgb(11, 27, 51));
        vista.setClickable(true); // o toque não passa para o Hub por baixo
        Button botao = new Button(this);
        botao.setText("Desbloquear o DW Hub");
        botao.setAllCaps(false);
        botao.setTextColor(Color.WHITE);
        botao.setTextSize(18);
        botao.setTypeface(Typeface.DEFAULT_BOLD);
        botao.setBackgroundColor(Color.TRANSPARENT);
        botao.setOnClickListener(v -> {
            if (!autenticando) pedirBiometria();
        });
        vista.addView(botao, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        addContentView(vista, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        capa = vista;
    }

    private void esconderCapa() {
        if (capa == null) return;
        ((ViewGroup) capa.getParent()).removeView(capa);
        capa = null;
    }
}
