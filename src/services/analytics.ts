export const ANALYTICS_KEY = "baddies-umami-consent";

export const ANALYTICS_CONSENT_CHANGED = "analytics-consent-changed";

export function hasAnalyticsConsent(): boolean {
  return localStorage.getItem(ANALYTICS_KEY) === "accepted";
}

export function saveAnalyticsConsent(consent: "accepted" | "refused"): void {
  localStorage.setItem(ANALYTICS_KEY, consent);

  window.dispatchEvent(new Event(ANALYTICS_CONSENT_CHANGED));
}

export async function trackPageView(path: string): Promise<void> {
  if (!hasAnalyticsConsent()) return;
  if (!navigator.onLine) return;
  if (!import.meta.env.PROD) return;

  // Uniquement la landing page
  if (path !== "/") return;

  try {
    await fetch("https://gateway.umami.is/api/send", {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "event",
        payload: {
          website: "90016e1e-d0e2-4ee6-aafb-b684833e8314",
          hostname: window.location.hostname,
          url: "/",
          title: "BADDIES",
        },
      }),
    });
  } catch {
    // Une erreur statistique ne bloque pas BADDIES.
  }
}
