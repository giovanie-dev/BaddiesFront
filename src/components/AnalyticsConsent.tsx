import { useState } from "react";
import { Link } from "react-router-dom";
import { ANALYTICS_KEY, saveAnalyticsConsent } from "../services/analytics";
import { hasHealthConsent, saveHealthConsent } from "../services/healthConsent";
import "../styles/components/analyticsConsent.scss";

export default function AnalyticsConsent() {
  const age = localStorage.getItem("baddies-age");

  const canEvaluate = age === "+15ans";

  const [visible, setVisible] = useState(
    () => localStorage.getItem(ANALYTICS_KEY) === null,
  );

  const [analytics, setAnalytics] = useState(false);
  const [health, setHealth] = useState(false);

  const saveChoices = () => {
    saveAnalyticsConsent(analytics ? "accepted" : "refused");
    if (canEvaluate && health && !hasHealthConsent()) {
      saveHealthConsent();
    }
    setVisible(false);
  };

  const refuseAll = () => {
    saveAnalyticsConsent("refused");
    // Ne retire pas un ancien consentement de santé
    // sans demande explicite de retrait.
    setVisible(false);
  };
  if (!visible || !canEvaluate) {
    return null;
  }

  return (
    <section
      className="analytics-consent"
      onClick={(event) => {
        if (event.target === event.currentTarget) setVisible(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-title"
    >
      <div className="analytics-consent-content">
        <h2 id="consent-title">Vos données, vos choix</h2>

        <p>
          Choisissez les utilisations facultatives de vos données. Vous pouvez
          modifier vos préférences dans les paramètres.
        </p>

        <label className="consent-option">
          <input
            type="checkbox"
            checked={analytics}
            onChange={(e) => setAnalytics(e.target.checked)}
          />
          <span>
            <strong>Statistiques</strong>
            <small>
              J'accepte l'utilisation d'Umami pour mesurer la fréquentation de
              la page de présentation et de la page d'accueil de BADDIES, sans
              cookies de suivi.
            </small>
          </span>
        </label>

        {canEvaluate && !hasHealthConsent() && (
          <label className="consent-option">
            <input
              type="checkbox"
              checked={health}
              onChange={(e) => setHealth(e.target.checked)}
            />
            <span>
              <strong>Données de santé</strong>
              <small>
                Je consens explicitement au traitement de mes réponses sur les
                douleurs, leur intensité, leur localisation et mes symptômes
                pour obtenir des conseils personnalisés.
              </small>
            </span>
          </label>
        )}

        <p>
          Les évaluations sauvegardées restent chiffrées sur cet appareil, sans
          synchronisation avec le compte. Le mot de passe local et le code de
          récupération sont distincts du mot de passe du compte. Leur perte peut
          empêcher l’accès à l’historique.
        </p>
        <p>
          Les choix sont indépendants et facultatifs. Les premiers gestes et
          l'urgence restent accessibles.
        </p>

        <Link to="/PrivacyPolicy">
          Consulter la politique de confidentialité
        </Link>

        <div className="analytics-consent-actions">
          <button
            type="button"
            className="analytics-refuse"
            onClick={refuseAll}
          >
            Refuser ces choix
          </button>

          <button
            type="button"
            className="analytics-accept"
            onClick={saveChoices}
          >
            Enregistrer mes choix
          </button>
        </div>
      </div>
    </section>
  );
}
