import type { HistorySession } from "./historyTypes";
import { finishHistoryAccess } from "./historyAccess";

// Événements pour informer les composants React
export const HISTORY_VAULT_CHANGED = "baddies:history-vault-changed";
export const HISTORY_VAULT_LOCKED = "baddies:history-vault-locked";

// Session temporaire en mémoire
let session: HistorySession | null = null;

let generation = 0;


// Informer les composants d'un changement
function notifyHistoryChanged(): void {

    window.dispatchEvent(
        new Event(HISTORY_VAULT_CHANGED)
    );
}


// Récupérer le propriétaire actuel
export function getCurrentOwner(): string | null {

    if (!localStorage.getItem("token")) {
        return null;
    }

    try {
        const user = JSON.parse(
            localStorage.getItem("user") ?? "null"
        );

        if (user?.id != null) {
            return String(user.id);
        }

        return null;

    } catch {
        return null;
    }
}


// Verrouiller l'historique
export function lockHistory(): void {

    session = null;

    generation++;

    finishHistoryAccess(true);

    notifyHistoryChanged();

    window.dispatchEvent(
        new Event(HISTORY_VAULT_LOCKED)
    );
}


// Vérifier si l'historique est déverrouillé
export function isHistoryUnlocked(): boolean {

    if (session === null) {
        return false;
    }

    return session.ownerId === getCurrentOwner();
}


// Erreur lorsque l'historique est verrouillé
export class HistoryLockedError extends Error {

    constructor() {
        super("Déverrouille ton historique avec ton mot de passe local.");
    }
}


// Vérifier et récupérer la session
export function checkSession(): HistorySession {

    if (session && session.ownerId !== getCurrentOwner()) {
        lockHistory();
    }

    if (session === null) {
        throw new HistoryLockedError();
    }

    return session;
}

export function getGeneration(): number {
    return generation;
}